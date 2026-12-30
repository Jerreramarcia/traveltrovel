import { DomainError, addDays, daysBetween, type Currency } from "@app/shared";
import { uuidv7 } from "../../../platform/uuid.js";
import {
  validateTripDates,
  type Stop,
  type StopSourcePlan,
  type Trip,
  type TripPlace,
  type TripSourcePlan,
} from "../domain/trip.js";
import { loadTrip, lockTrip } from "./access.js";
import { saveDays, type StopDeps } from "./stop-use-cases.js";
import { publishPlanChanged } from "./trip-use-cases.js";

/** Una parada que `planes` copia en un viaje: lo que se guarda, más de qué parada del plan sale. */
export type NewStopFromPlan = {
  place: TripPlace;
  startTime: string | null;
  durationMinutes: number | null;
  notes: string | null;
  travelNote: string | null;
  sourcePlan: StopSourcePlan;
};

/** Un día del plan con las paradas que van a ese día del viaje. */
export type PlanDayToCopy = { stops: NewStopFromPlan[] };

const doesNotFit = () => new DomainError("PLAN_DOES_NOT_FIT", "El plan no cabe desde ese día", 422);

// Ids v7 con el reloj del caso de uso, como el resto de ids nuevos de la API: ordenan por fecha.
const stopOf = (tripId: string, input: NewStopFromPlan, dayNumber: number, at: Date): Stop => ({
  id: uuidv7(at.getTime()),
  tripId,
  dayNumber,
  position: 0,
  place: input.place,
  startTime: input.startTime,
  durationMinutes: input.durationMinutes,
  estimatedCost: null,
  notes: input.notes,
  travelFromPrevious: null,
  travelNote: input.travelNote,
  sourcePlan: input.sourcePlan,
  createdAt: at,
  updatedAt: at,
});

/**
 * Copia los días de un plan en un viaje: el día `i` del plan va al día `startDay + i`, detrás de
 * las paradas que ya hubiera. Todo en una transacción: si el plan no cabe desde ese día (422
 * `PLAN_DOES_NOT_FIT`) o algo falla, no se crea nada. Hay que poder editar el plan del viaje
 * (organizador o viajero). Si se da `plan`, el viaje lo recuerda como su plan de origen.
 */
export async function addStopsFromPlan(
  deps: StopDeps,
  profileId: string,
  tripId: string,
  startDay: number,
  days: PlanDayToCopy[],
  plan?: TripSourcePlan,
): Promise<void> {
  await loadTrip(deps, profileId, tripId, "editPlan");
  const saved = await deps.repo.withTransaction(async (repo) => {
    const trip = await lockTrip(repo, tripId);
    const dayCount = daysBetween(trip.startDate, trip.endDate) + 1;
    if (startDay < 1 || days.length < 1 || startDay + days.length - 1 > dayCount) {
      throw doesNotFit();
    }
    const stops = await repo.getStops(tripId);
    const at = deps.now();
    const touched = new Map<number, Stop[]>();
    days.forEach((day, i) => {
      if (day.stops.length === 0) return;
      const dayNumber = startDay + i;
      const existing = stops.filter((s) => s.dayNumber === dayNumber);
      touched.set(dayNumber, [
        ...existing,
        ...day.stops.map((s) => stopOf(tripId, s, dayNumber, at)),
      ]);
    });
    await saveDays(repo, deps.estimator, tripId, touched);
    const updated: Trip = { ...trip, sourcePlan: plan ?? trip.sourcePlan, updatedAt: at };
    await repo.update(updated);
    return updated;
  });
  await publishPlanChanged(deps, saved, profileId);
}

export type CreateTripFromPlanInput = {
  name: string;
  destination: TripPlace;
  timeZone: string;
  currency: Currency;
  /** Primer día del viaje (`YYYY-MM-DD`): el de llegada. */
  startDate: string;
  days: PlanDayToCopy[];
  plan: TripSourcePlan;
};

/**
 * Crea un viaje de tantos días como el plan, empezando en `startDate`, con las paradas de cada día.
 * El viaje y sus paradas se guardan juntos; la persona queda como organizadora.
 */
export async function createTripFromPlan(
  deps: StopDeps,
  profileId: string,
  input: CreateTripFromPlanInput,
): Promise<{ tripId: string }> {
  const endDate = addDays(input.startDate, Math.max(input.days.length, 1) - 1);
  validateTripDates(input.startDate, endDate);
  const at = deps.now();
  const trip: Trip = {
    id: uuidv7(at.getTime()),
    ownerProfileId: profileId,
    name: input.name,
    destination: input.destination,
    timeZone: input.timeZone,
    currency: input.currency,
    startDate: input.startDate,
    endDate,
    archivedAt: null,
    sourcePlan: input.plan,
    createdAt: at,
    updatedAt: at,
  };
  await deps.repo.withTransaction(async (repo) => {
    await repo.insert(trip);
    const days = new Map<number, Stop[]>();
    input.days.forEach((day, i) => {
      if (day.stops.length === 0) return;
      days.set(
        i + 1,
        day.stops.map((s) => stopOf(trip.id, s, i + 1, at)),
      );
    });
    await saveDays(repo, deps.estimator, trip.id, days);
  });
  try {
    await deps.membership.ensureOrganizer(trip.id, profileId);
  } catch (error) {
    // Sin organizador el viaje no lo vería nadie: no se deja a medias.
    await deps.repo.delete(trip.id);
    throw error;
  }
  return { tripId: trip.id };
}

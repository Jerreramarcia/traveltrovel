import { DomainError, daysBetween, type Money } from "@app/shared";
import type { TravelTimeEstimator } from "../../lugares/index.js";
import { fitsInPlace, insertByTime, moveStop, renumber } from "../domain/stop-order.js";
import type { Stop, Trip, TripPlace } from "../domain/trip.js";
import { loadTrip, lockTrip } from "./access.js";
import type { TripRepository } from "./trip-repository.js";
import { getTrip, publishPlanChanged, type TripDeps, type TripDetails } from "./trip-use-cases.js";

export type StopDeps = TripDeps & { estimator: TravelTimeEstimator };

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/**
 * Primera parada del día sin traslado; cada siguiente con el traslado a pie desde la anterior.
 * Los metros se redondean: el contrato los pide enteros y el estimador devuelve decimales.
 */
export async function withTravel(day: Stop[], estimator: TravelTimeEstimator): Promise<Stop[]> {
  const result: Stop[] = [];
  for (const [index, stop] of day.entries()) {
    const previous = day[index - 1];
    if (!previous) {
      result.push({ ...stop, travelFromPrevious: null });
      continue;
    }
    const estimate = await estimator.estimate(previous.place, stop.place);
    result.push({
      ...stop,
      travelFromPrevious: { ...estimate, distanceMeters: Math.round(estimate.distanceMeters) },
    });
  }
  return result;
}

/**
 * Escribir en el plan exige poder editarlo. Se comprueba antes de abrir la transacción, nunca
 * dentro (ver `lockTrip`); dentro solo se bloquea el viaje.
 */
async function requireEditPlan(deps: StopDeps, profileId: string, tripId: string): Promise<void> {
  await loadTrip(deps, profileId, tripId, "editPlan");
}

/** Dentro de la transacción que escribe: así el día se comprueba contra el viaje que se va a guardar. */
function requireDayWithin(trip: Trip, dayNumber: number): void {
  const dayCount = daysBetween(trip.startDate, trip.endDate) + 1;
  if (dayNumber < 1 || dayNumber > dayCount) {
    throw new DomainError("INVALID_REQUEST", "El día no existe en este viaje", 400);
  }
}

const dayOf = (stops: Stop[], dayNumber: number) => stops.filter((s) => s.dayNumber === dayNumber);

/** Ordena, numera, calcula traslados y guarda esos días (sustituyendo los que había). */
export async function saveDays(
  repo: TripRepository,
  estimator: TravelTimeEstimator,
  tripId: string,
  days: Map<number, Stop[]>,
): Promise<void> {
  const saved: Stop[] = [];
  for (const day of days.values()) saved.push(...(await withTravel(renumber(day), estimator)));
  await repo.replaceDayStops(tripId, [...days.keys()], saved);
}

export type StopCreateInput = {
  id?: string;
  dayNumber: number;
  place: TripPlace;
  startTime?: string | null;
  durationMinutes?: number | null;
  estimatedCost?: Money | null;
  notes?: string | null;
};

/**
 * Sin hora va al final del día; con hora, antes de la primera parada con hora mayor. Un `id` que ya
 * es de una parada de este viaje es un reintento (devuelve el viaje tal cual); si es de otro, 409.
 */
export async function addStop(
  deps: StopDeps,
  profileId: string,
  tripId: string,
  input: StopCreateInput,
): Promise<TripDetails> {
  const id = input.id ?? crypto.randomUUID();
  // El viaje si se guardó la parada; `null` si era un reintento y no cambió nada.
  let saved: Trip | null = null;
  await requireEditPlan(deps, profileId, tripId);
  try {
    saved = await deps.repo.withTransaction(async (repo) => {
      const trip = await lockTrip(repo, tripId);
      const stops = await repo.getStops(tripId);
      if (input.id !== undefined) {
        if (stops.some((s) => s.id === id)) return null;
        if (await repo.stopExists(id)) {
          throw new DomainError("ID_CONFLICT", "Ese identificador ya está en uso", 409);
        }
      }
      requireDayWithin(trip, input.dayNumber);
      const at = deps.now();
      const stop: Stop = {
        id,
        tripId,
        dayNumber: input.dayNumber,
        position: 0,
        place: input.place,
        startTime: input.startTime ?? null,
        durationMinutes: input.durationMinutes ?? null,
        estimatedCost: input.estimatedCost ?? null,
        notes: input.notes ?? null,
        travelFromPrevious: null,
        travelNote: null,
        sourcePlan: null,
        createdAt: at,
        updatedAt: at,
      };
      const day = insertByTime(dayOf(stops, input.dayNumber), stop);
      await saveDays(repo, deps.estimator, tripId, new Map([[input.dayNumber, day]]));
      return trip;
    });
  } catch (error) {
    // Sin acceso no hay reintento que valga: el 403 de un `viewer` (y el 404 de quien no es
    // miembro) ya salen antes de la transacción; dentro, un 404 es un viaje borrado entretanto.
    if (
      error instanceof DomainError &&
      (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")
    ) {
      throw error;
    }
    // Dos peticiones con el mismo `id` a la vez: la perdedora lo trata como un reintento.
    const raced =
      input.id !== undefined && (await deps.repo.getStops(tripId)).some((s) => s.id === id);
    if (!raced) throw error;
  }
  if (saved) await publishPlanChanged(deps, saved, profileId);
  return await getTrip(deps, profileId, tripId);
}

export type StopPatchInput = {
  place?: TripPlace;
  startTime?: string | null;
  durationMinutes?: number | null;
  estimatedCost?: Money | null;
  notes?: string | null;
};

/** Carga las paradas del viaje y la que se pide; si no es de este viaje, 404. */
async function loadStop(repo: TripRepository, tripId: string, stopId: string) {
  const stops = await repo.getStops(tripId);
  const stop = stops.find((s) => s.id === stopId);
  if (!stop) throw notFound();
  return { stops, stop };
}

/**
 * Poner o cambiar la hora recoloca la parada entre las que tienen hora; quitarla la deja donde está.
 * Cambiar el lugar recalcula los traslados.
 */
export async function updateStop(
  deps: StopDeps,
  profileId: string,
  tripId: string,
  stopId: string,
  patch: StopPatchInput,
): Promise<TripDetails> {
  await requireEditPlan(deps, profileId, tripId);
  const trip = await deps.repo.withTransaction(async (repo) => {
    const trip = await lockTrip(repo, tripId);
    const { stops, stop } = await loadStop(repo, tripId, stopId);
    const updated: Stop = {
      ...stop,
      place: patch.place ?? stop.place,
      startTime: patch.startTime === undefined ? stop.startTime : patch.startTime,
      durationMinutes:
        patch.durationMinutes === undefined ? stop.durationMinutes : patch.durationMinutes,
      estimatedCost: patch.estimatedCost === undefined ? stop.estimatedCost : patch.estimatedCost,
      notes: patch.notes === undefined ? stop.notes : patch.notes,
      updatedAt: deps.now(),
    };
    const day = dayOf(stops, stop.dayNumber);
    const inPlace = day.map((s) => (s.id === stopId ? updated : s));
    // Con una hora nueva se queda donde está si encaja; si no, se coloca entre las que tienen hora.
    const reorder =
      updated.startTime !== null &&
      updated.startTime !== stop.startTime &&
      !fitsInPlace(inPlace, updated);
    const ordered = reorder ? insertByTime(day, updated) : inPlace;
    await saveDays(repo, deps.estimator, tripId, new Map([[stop.dayNumber, ordered]]));
    return trip;
  });
  await publishPlanChanged(deps, trip, profileId);
  return await getTrip(deps, profileId, tripId);
}

export async function deleteStop(
  deps: StopDeps,
  profileId: string,
  tripId: string,
  stopId: string,
): Promise<TripDetails> {
  await requireEditPlan(deps, profileId, tripId);
  const trip = await deps.repo.withTransaction(async (repo) => {
    const trip = await lockTrip(repo, tripId);
    const { stops, stop } = await loadStop(repo, tripId, stopId);
    const day = dayOf(stops, stop.dayNumber).filter((s) => s.id !== stopId);
    await saveDays(repo, deps.estimator, tripId, new Map([[stop.dayNumber, day]]));
    return trip;
  });
  await publishPlanChanged(deps, trip, profileId);
  return await getTrip(deps, profileId, tripId);
}

/**
 * Mueve la parada a `index` del día `dayNumber` (el mismo u otro). Si tiene hora y ya no encaja,
 * la pierde y se queda donde cayó. Se recalculan el día de origen y el de destino.
 */
export async function moveStopTo(
  deps: StopDeps,
  profileId: string,
  tripId: string,
  stopId: string,
  target: { dayNumber: number; index: number },
): Promise<TripDetails> {
  await requireEditPlan(deps, profileId, tripId);
  const trip = await deps.repo.withTransaction(async (repo) => {
    const trip = await lockTrip(repo, tripId);
    const { stops, stop } = await loadStop(repo, tripId, stopId);
    requireDayWithin(trip, target.dayNumber);
    const moved: Stop = { ...stop, dayNumber: target.dayNumber, updatedAt: deps.now() };
    const days = new Map<number, Stop[]>();
    if (stop.dayNumber !== target.dayNumber) {
      days.set(
        stop.dayNumber,
        dayOf(stops, stop.dayNumber).filter((s) => s.id !== stopId),
      );
    }
    days.set(target.dayNumber, moveStop(dayOf(stops, target.dayNumber), moved, target.index));
    await saveDays(repo, deps.estimator, tripId, days);
    return trip;
  });
  await publishPlanChanged(deps, trip, profileId);
  return await getTrip(deps, profileId, tripId);
}

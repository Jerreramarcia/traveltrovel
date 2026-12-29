import { DomainError, daysBetween, type Currency, nowInZone, tripStatus } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { TimeZoneLookup } from "../../lugares/index.js";
import type { TripDeleted, TripPlanChanged } from "../domain/events.js";
import { validateTripDates, type Stop, type Trip, type TripPlace } from "../domain/trip.js";
import { loadTrip, lockTrip } from "./access.js";
import type { TripExpenses } from "./trip-expenses.js";
import type { TripMembership, TripRole } from "./trip-membership.js";
import type { TripRepository } from "./trip-repository.js";

export type TripDeps = {
  repo: TripRepository;
  timeZones: TimeZoneLookup;
  now: () => Date;
  /** Quién es miembro de cada viaje y con qué rol (lo implementa `grupo`). */
  membership: TripMembership;
  /** Si el viaje ya tiene gastos o pagos (lo implementa `gastos`). */
  expenses: TripExpenses;
  events: EventBus;
};

export type TripStatus = "upcoming" | "ongoing" | "past";

/** Un viaje con su estado según el reloj de su zona horaria y el rol de quien pregunta. */
export type TripWithStatus = { trip: Trip; status: TripStatus; role: TripRole };
export type TripOverview = TripWithStatus & { stopCount: number };
export type TripDetails = TripWithStatus & { stops: Stop[] };

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

function statusOf(trip: Trip, now: Date): TripStatus {
  return tripStatus(trip, nowInZone(trip.timeZone, now).date);
}

async function detailsOf(deps: TripDeps, trip: Trip, role: TripRole): Promise<TripDetails> {
  return {
    trip,
    status: statusOf(trip, deps.now()),
    role,
    stops: await deps.repo.getStops(trip.id),
  };
}

/** Avisa de un cambio del plan ya confirmado. */
export async function publishPlanChanged(
  deps: Pick<TripDeps, "events" | "now">,
  trip: Trip,
  actorProfileId: string,
): Promise<void> {
  const event: TripPlanChanged = {
    type: "viajes.TripPlanChanged",
    occurredAt: deps.now(),
    tripId: trip.id,
    tripName: trip.name,
    actorProfileId,
  };
  await deps.events.publish(event);
}

export type CreateTripInput = {
  id?: string;
  name: string;
  destination: TripPlace;
  startDate: string;
  endDate: string;
  /** La que la ruta resuelve: la pedida o, si no, la del perfil. */
  currency: Currency;
};

/**
 * `created: false` cuando el `id` ya es de un viaje del que la persona es miembro (reintento de la
 * app): se devuelve tal cual. El autor queda como organizador.
 */
export async function createTrip(
  deps: TripDeps,
  profileId: string,
  input: CreateTripInput,
): Promise<TripDetails & { created: boolean }> {
  validateTripDates(input.startDate, input.endDate);
  const id = input.id ?? crypto.randomUUID();

  const existing = async (): Promise<(TripDetails & { created: boolean }) | null> => {
    const found = await deps.repo.findById(id);
    if (!found) return null;
    // Si la primera vez falló `ensureOrganizer`, el reintento del autor lo completa.
    if (found.ownerProfileId === profileId) await deps.membership.ensureOrganizer(id, profileId);
    const role = await deps.membership.roleOf(id, profileId);
    if (!role) throw new DomainError("ID_CONFLICT", "Ese identificador ya está en uso", 409);
    return { ...(await detailsOf(deps, found, role)), created: false };
  };

  if (input.id !== undefined) {
    const already = await existing();
    if (already) return already;
  }

  const at = deps.now();
  const trip: Trip = {
    id,
    ownerProfileId: profileId,
    name: input.name,
    destination: input.destination,
    timeZone: deps.timeZones.zoneAt(input.destination),
    currency: input.currency,
    startDate: input.startDate,
    endDate: input.endDate,
    archivedAt: null,
    sourcePlan: null,
    createdAt: at,
    updatedAt: at,
  };
  try {
    await deps.repo.insert(trip);
  } catch (error) {
    // Dos peticiones con el mismo `id` a la vez: la perdedora lo trata como un reintento.
    const raced = await existing();
    if (raced) return raced;
    throw error;
  }
  await deps.membership.ensureOrganizer(id, profileId);
  return { trip, status: statusOf(trip, deps.now()), role: "organizer", stops: [], created: true };
}

export async function listTrips(deps: TripDeps, profileId: string): Promise<TripOverview[]> {
  const roles = await deps.membership.rolesOf(profileId);
  const trips = await deps.repo.listByIds([...roles.keys()]);
  const now = deps.now();
  const overviews = await Promise.all(
    trips.map(async (trip): Promise<TripOverview | null> => {
      const role = roles.get(trip.id);
      if (!role) return null;
      const stopCount = (await deps.repo.getStops(trip.id)).length;
      return { trip, status: statusOf(trip, now), role, stopCount };
    }),
  );
  return overviews.filter((o) => o !== null);
}

export async function getTrip(
  deps: TripDeps,
  profileId: string,
  tripId: string,
): Promise<TripDetails> {
  const { trip, role } = await loadTrip(deps, profileId, tripId, "read");
  return await detailsOf(deps, trip, role);
}

export type TripPatchInput = {
  name?: string;
  destination?: TripPlace;
  startDate?: string;
  endDate?: string;
  currency?: Currency;
};

/**
 * Cambiar la moneda con gastos o pagos es un 409 `TRIP_CURRENCY_LOCKED`. Acortar el viaje con paradas en los días que sobran es un 409 y no cambia nada; mover el viaje
 * sin perder días no toca las paradas (van por número de día). Si cambia el destino se recalcula
 * la zona horaria.
 */
export async function updateTrip(
  deps: TripDeps,
  profileId: string,
  tripId: string,
  patch: TripPatchInput,
): Promise<TripDetails> {
  // El acceso, antes de abrir la transacción (ver `lockTrip`). Comprobar los días y guardar van
  // en la misma transacción que las paradas nuevas leen.
  const { trip: before, role } = await loadTrip(deps, profileId, tripId, "editPlan");
  // `gastos` usa la conexión de fuera: se pregunta antes de la transacción, como el acceso.
  if (
    patch.currency !== undefined &&
    patch.currency !== before.currency &&
    (await deps.expenses.hasActivity(tripId))
  ) {
    throw new DomainError(
      "TRIP_CURRENCY_LOCKED",
      "La moneda no se puede cambiar con gastos en el viaje",
      409,
    );
  }
  const details = await deps.repo.withTransaction(async (repo): Promise<TripDetails> => {
    const current = await lockTrip(repo, tripId);
    const startDate = patch.startDate ?? current.startDate;
    const endDate = patch.endDate ?? current.endDate;
    validateTripDates(startDate, endDate);

    const stops = await repo.getStops(tripId);
    const dayCount = daysBetween(startDate, endDate) + 1;
    const days = [...new Set(stops.filter((s) => s.dayNumber > dayCount).map((s) => s.dayNumber))];
    if (days.length > 0) {
      throw new DomainError(
        "TRIP_DAYS_HAVE_STOPS",
        "Hay paradas en los días que se quitarían",
        409,
        { days: days.sort((a, b) => a - b) },
      );
    }

    const destination = patch.destination ?? current.destination;
    const updated: Trip = {
      ...current,
      name: patch.name ?? current.name,
      destination,
      timeZone: patch.destination ? deps.timeZones.zoneAt(destination) : current.timeZone,
      currency: patch.currency ?? current.currency,
      startDate,
      endDate,
      updatedAt: deps.now(),
    };
    if (!(await repo.update(updated))) throw notFound();
    return { trip: updated, status: statusOf(updated, deps.now()), role, stops };
  });
  await publishPlanChanged(deps, details.trip, profileId);
  return details;
}

async function setArchived(
  deps: TripDeps,
  profileId: string,
  tripId: string,
  archived: boolean,
): Promise<TripDetails> {
  const { trip: current, role } = await loadTrip(deps, profileId, tripId, "manage");
  // Ya estaba así: no se toca (y `archivedAt` conserva la fecha original).
  if ((current.archivedAt !== null) === archived) return await detailsOf(deps, current, role);
  const at = deps.now();
  const updated: Trip = { ...current, archivedAt: archived ? at : null, updatedAt: at };
  if (!(await deps.repo.update(updated))) throw notFound();
  return await detailsOf(deps, updated, role);
}

export const archiveTrip = (deps: TripDeps, profileId: string, tripId: string) =>
  setArchived(deps, profileId, tripId, true);

export const reopenTrip = (deps: TripDeps, profileId: string, tripId: string) =>
  setArchived(deps, profileId, tripId, false);

export async function deleteTrip(deps: TripDeps, profileId: string, tripId: string): Promise<void> {
  const { trip } = await loadTrip(deps, profileId, tripId, "manage");
  // Los destinatarios se leen antes de borrar: después ya no quedaría nadie a quien avisar.
  const recipientProfileIds = await deps.membership.activeMemberProfileIds(tripId);
  // Si se borró entre medias, el resultado que la persona quería ya se cumple (y ya se avisó).
  if (!(await deps.repo.delete(tripId))) return;
  const event: TripDeleted = {
    type: "viajes.TripDeleted",
    occurredAt: deps.now(),
    tripId,
    tripName: trip.name,
    actorProfileId: profileId,
    recipientProfileIds,
  };
  await deps.events.publish(event);
}

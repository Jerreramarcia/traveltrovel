import { DomainError, daysBetween, nowInZone, tripStatus } from "@app/shared";
import type { TimeZoneLookup } from "../../lugares/index.js";
import { validateTripDates, type Stop, type Trip, type TripPlace } from "../domain/trip.js";
import { canAccessTrip } from "./access.js";
import type { TripRepository } from "./trip-repository.js";

export type TripDeps = {
  repo: TripRepository;
  timeZones: TimeZoneLookup;
  now: () => Date;
};

export type TripStatus = "upcoming" | "ongoing" | "past";

/** Un viaje con su estado según el reloj de su zona horaria. */
export type TripWithStatus = { trip: Trip; status: TripStatus };
export type TripOverview = TripWithStatus & { stopCount: number };
export type TripDetails = TripWithStatus & { stops: Stop[] };

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

function statusOf(trip: Trip, now: Date): TripStatus {
  return tripStatus(trip, nowInZone(trip.timeZone, now).date);
}

/** Carga el viaje; si no existe o no es de esa persona, el mismo 404. */
export async function loadOwned(
  repo: TripRepository,
  profileId: string,
  tripId: string,
): Promise<Trip> {
  const trip = await repo.findById(tripId);
  if (!trip || !canAccessTrip(trip, profileId)) throw notFound();
  return trip;
}

/** Como `loadOwned`, bloqueando la fila del viaje: para el principio de toda transacción que escribe. */
export async function loadOwnedForUpdate(
  repo: TripRepository,
  profileId: string,
  tripId: string,
): Promise<Trip> {
  const trip = await repo.findByIdForUpdate(tripId);
  if (!trip || !canAccessTrip(trip, profileId)) throw notFound();
  return trip;
}

async function detailsOf(deps: TripDeps, trip: Trip): Promise<TripDetails> {
  return { trip, status: statusOf(trip, deps.now()), stops: await deps.repo.getStops(trip.id) };
}

export type CreateTripInput = {
  id?: string;
  name: string;
  destination: TripPlace;
  startDate: string;
  endDate: string;
};

/** `created: false` cuando el `id` ya era de esta persona (reintento de la app): se devuelve tal cual. */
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
    if (!canAccessTrip(found, profileId)) {
      throw new DomainError("ID_CONFLICT", "Ese identificador ya está en uso", 409);
    }
    return { ...(await detailsOf(deps, found)), created: false };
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
    startDate: input.startDate,
    endDate: input.endDate,
    archivedAt: null,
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
  return { trip, status: statusOf(trip, deps.now()), stops: [], created: true };
}

export async function listTrips(deps: TripDeps, profileId: string): Promise<TripOverview[]> {
  const trips = await deps.repo.listByOwner(profileId);
  const now = deps.now();
  return await Promise.all(
    trips.map(async (trip) => ({
      trip,
      status: statusOf(trip, now),
      stopCount: (await deps.repo.getStops(trip.id)).length,
    })),
  );
}

export async function getTrip(
  deps: TripDeps,
  profileId: string,
  tripId: string,
): Promise<TripDetails> {
  return await detailsOf(deps, await loadOwned(deps.repo, profileId, tripId));
}

export type TripPatchInput = {
  name?: string;
  destination?: TripPlace;
  startDate?: string;
  endDate?: string;
};

/**
 * Acortar el viaje con paradas en los días que sobran es un 409 y no cambia nada; mover el viaje
 * sin perder días no toca las paradas (van por número de día). Si cambia el destino se recalcula
 * la zona horaria.
 */
export async function updateTrip(
  deps: TripDeps,
  profileId: string,
  tripId: string,
  patch: TripPatchInput,
): Promise<TripDetails> {
  // Comprobar los días y guardar van en la misma transacción que las paradas nuevas leen.
  return await deps.repo.withTransaction(async (repo) => {
    const current = await loadOwnedForUpdate(repo, profileId, tripId);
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
      startDate,
      endDate,
      updatedAt: deps.now(),
    };
    if (!(await repo.update(updated))) throw notFound();
    return { trip: updated, status: statusOf(updated, deps.now()), stops };
  });
}

async function setArchived(
  deps: TripDeps,
  profileId: string,
  tripId: string,
  archived: boolean,
): Promise<TripDetails> {
  const current = await loadOwned(deps.repo, profileId, tripId);
  // Ya estaba así: no se toca (y `archivedAt` conserva la fecha original).
  if ((current.archivedAt !== null) === archived) return await detailsOf(deps, current);
  const at = deps.now();
  const updated: Trip = { ...current, archivedAt: archived ? at : null, updatedAt: at };
  if (!(await deps.repo.update(updated))) throw notFound();
  return await detailsOf(deps, updated);
}

export const archiveTrip = (deps: TripDeps, profileId: string, tripId: string) =>
  setArchived(deps, profileId, tripId, true);

export const reopenTrip = (deps: TripDeps, profileId: string, tripId: string) =>
  setArchived(deps, profileId, tripId, false);

export async function deleteTrip(deps: TripDeps, profileId: string, tripId: string): Promise<void> {
  await loadOwned(deps.repo, profileId, tripId);
  // Si se borró entre medias, el resultado que la persona quería ya se cumple.
  await deps.repo.delete(tripId);
}

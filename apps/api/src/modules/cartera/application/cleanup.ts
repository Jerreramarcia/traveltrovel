import type { DomainEvent } from "@app/shared";
import type { FileStorage } from "../../../platform/file-storage.js";
import { bookingPrefix, tripBookingsPrefix, type Booking } from "../domain/booking.js";
import type { BookingRepository } from "./booking-repository.js";

type CleanupDeps = { repo: BookingRepository; storage: FileStorage };

/** Borrado de los datos de la Cartera de un viaje (lo usa también el borrado de cuenta en `app.ts`). */
export interface CarteraCleanup {
  deleteTripData(tripId: string): Promise<void>;
}

/** Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca. */
export function createCarteraCleanup(deps: CleanupDeps): CarteraCleanup {
  return {
    async deleteTripData(tripId) {
      await deps.repo.deleteTripData(tripId);
      await deps.storage.deletePrefix(tripBookingsPrefix(tripId));
    },
  };
}

/** Lo que `cartera` necesita de `viajes.TripDeleted` (`cartera` no importa `viajes`). */
export type TripDeletedEvent = DomainEvent & { type: "viajes.TripDeleted"; tripId: string };

/** Lo que `cartera` necesita de `identidad.AccountDeleted` (`cartera` no importa `identidad`). */
export type AccountDeletedEvent = DomainEvent & {
  type: "identidad.AccountDeleted";
  profileId: string;
};

/**
 * Lo que `cartera` necesita de `grupo.MemberLeft` (`cartera` no importa `grupo`). Solo lo publica
 * quien sale por su cuenta, así que `actorProfileId` es quien sale.
 */
export type MemberLeftEvent = DomainEvent & {
  type: "grupo.MemberLeft";
  tripId: string;
  actorProfileId: string | null;
};

/**
 * Lo que `cartera` necesita de `grupo.GuestClaimUndone`: la cuenta `memberProfileId` recibe una
 * fila nueva en el viaje, así que lo privado suyo de ese viaje se borra como en `MemberLeft`.
 */
export type GuestClaimUndoneEvent = DomainEvent & {
  type: "grupo.GuestClaimUndone";
  tripId: string;
  memberProfileId: string;
};

async function deleteBookings(deps: CleanupDeps, list: Booking[]): Promise<void> {
  for (const b of list) {
    await deps.repo.deleteBooking(b.id);
    await deps.storage.deletePrefix(bookingPrefix(b.tripId, b.id));
  }
}

/**
 * Borrar la cuenta borra sus reservas privadas (con sus ficheros) y deja las del grupo sin autor:
 * desde entonces no salen como de nadie.
 */
export async function handleAccountDeleted(
  deps: CleanupDeps,
  event: Pick<AccountDeletedEvent, "profileId">,
): Promise<void> {
  await deleteBookings(deps, await deps.repo.listPrivateOf(event.profileId));
  await deps.repo.forgetProfile(event.profileId);
}

/** Salir del viaje borra las reservas privadas de quien sale en ese viaje; las del grupo se quedan. */
export async function handleMemberLeft(
  deps: CleanupDeps,
  event: Pick<MemberLeftEvent, "tripId" | "actorProfileId">,
): Promise<void> {
  if (event.actorProfileId === null) return;
  await deleteBookings(deps, await deps.repo.listPrivateOf(event.actorProfileId, event.tripId));
}

/** Deshacer una ficha ocupada borra las reservas privadas de esa cuenta en el viaje, como al salir. */
export async function handleGuestClaimUndone(
  deps: CleanupDeps,
  event: Pick<GuestClaimUndoneEvent, "tripId" | "memberProfileId">,
): Promise<void> {
  await deleteBookings(deps, await deps.repo.listPrivateOf(event.memberProfileId, event.tripId));
}

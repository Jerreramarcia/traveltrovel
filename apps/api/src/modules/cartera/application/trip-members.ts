import { DomainError } from "@app/shared";
import type { Booking } from "../domain/booking.js";

/** Rol en el viaje de quien tiene cuenta y está activo. */
export type TripRole = "organizer" | "traveler" | "spender" | "viewer";

/**
 * Puerto por el que `cartera` pregunta por las personas del viaje. Se conecta en `app.ts` sobre
 * `grupo`; `cartera` no importa `grupo` ni `viajes`.
 */
export interface TripMembers {
  /** Rol de una persona con cuenta si es miembro activo; `null` si no (ni miembro ni activo). */
  roleOf(tripId: string, profileId: string): Promise<TripRole | null>;
  /** Nombre en el viaje de cada cuenta que estuvo en él (también quien salió). */
  namesOf(tripId: string): Promise<Map<string, string>>;
}

/** El nombre de quien ya no está o no se encuentra: nunca se enseña un id. */
export const FORMER_MEMBER = "Antiguo miembro";

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);

/** Crean, editan y borran las reservas del grupo; las privadas, cualquiera con la suya. */
const GROUP_WRITERS: readonly TripRole[] = ["organizer", "traveler"];

/**
 * Toda decisión de acceso a la Cartera pasa por aquí. Quien no es miembro activo: 404. Se llama
 * antes de abrir una transacción.
 */
export async function memberRole(
  members: TripMembers,
  profileId: string,
  tripId: string,
): Promise<TripRole> {
  const role = await members.roleOf(tripId, profileId);
  if (!role) throw notFound();
  return role;
}

/** La ve todo el grupo si es del grupo; si es privada, solo su dueña. */
export function canSee(b: Booking, profileId: string): boolean {
  return b.visibility === "group" || b.ownerProfileId === profileId;
}

/**
 * La reserva que pide la persona: 404 si no existe en ese viaje o es privada de otra persona
 * (también para el organizador: así no se revela que existe).
 */
export function visibleOrNotFound(b: Booking | null, tripId: string, profileId: string): Booking {
  if (!b || b.tripId !== tripId || !canSee(b, profileId)) throw notFound();
  return b;
}

/** Escribir una reserva con esa visibilidad: del grupo, organizador y viajero; privada, todos. */
export function checkCanWrite(role: TripRole, visibility: Booking["visibility"]): void {
  if (visibility === "group" && !GROUP_WRITERS.includes(role)) throw forbidden();
}

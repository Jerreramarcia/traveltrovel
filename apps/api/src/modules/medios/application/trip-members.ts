import { DomainError } from "@app/shared";

/** Rol en el viaje de quien tiene cuenta y está activo. */
export type TripRole = "organizer" | "traveler" | "spender" | "viewer";

/** Lo que `medios` necesita del plan del viaje para comprobar dónde se coloca una foto. */
export type TripPlan = { startDate: string; endDate: string; stopIds: string[] };

/**
 * Puerto por el que `medios` pregunta por las personas y el plan del viaje. Se conecta en `app.ts`
 * sobre `grupo` y `viajes`; `medios` no importa ninguno de los dos.
 */
export interface TripMembers {
  /** Rol de una persona con cuenta si es miembro activo; `null` si no (ni miembro ni activo). */
  roleOf(tripId: string, profileId: string): Promise<TripRole | null>;
  /** Nombre en el viaje de cada cuenta que estuvo en él (también quien salió). */
  namesOf(tripId: string): Promise<Map<string, string>>;
  /** Fechas (`YYYY-MM-DD`) y paradas del viaje tal como están; `null` si ya no existe. */
  planOf(tripId: string): Promise<TripPlan | null>;
}

/** El nombre de quien ya no está en el viaje o no se encuentra: nunca se enseña un id. */
export const FORMER_MEMBER = "Antiguo miembro";

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);

/** Suben fotos todos menos «Solo ver». */
const UPLOADERS: readonly TripRole[] = ["organizer", "traveler", "spender"];

/**
 * Toda decisión de acceso a las fotos pasa por aquí. Quien no es miembro activo: 404. Se llama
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

export function checkCanUpload(role: TripRole): void {
  if (!UPLOADERS.includes(role)) throw forbidden();
}

/** Recolocan y borran una foto quien la subió (con el rol que tenga) y el organizador. */
export function checkCanChange(
  role: TripRole,
  profileId: string,
  photo: { uploadedBy: string | null },
): void {
  if (role !== "organizer" && photo.uploadedBy !== profileId) throw forbidden();
}

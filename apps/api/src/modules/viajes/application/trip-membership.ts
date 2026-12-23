/** Rol de una persona con cuenta en un viaje. */
export type TripRole = "organizer" | "traveler" | "spender" | "viewer";

/**
 * Puerto por el que `viajes` pregunta quién es miembro de un viaje y con qué rol. Lo implementa
 * `grupo` y se conecta en `app.ts`: `viajes` nunca importa `grupo`.
 */
export interface TripMembership {
  /** El rol de un miembro activo; `null` si no lo es (nunca entró o ya salió). */
  roleOf(tripId: string, profileId: string): Promise<TripRole | null>;
  /** El rol en cada viaje donde la persona es miembro activa, en una sola consulta. */
  rolesOf(profileId: string): Promise<Map<string, TripRole>>;
  /** Los viajes donde la persona es miembro activo. */
  tripIdsOf(profileId: string): Promise<string[]>;
  /** Los perfiles de los miembros activos con cuenta. */
  activeMemberProfileIds(tripId: string): Promise<string[]>;
  /** Si el viaje no tiene participantes, crea a esa persona como organizador; si los tiene, nada. */
  ensureOrganizer(tripId: string, profileId: string): Promise<void>;
}

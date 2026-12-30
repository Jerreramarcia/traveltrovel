import { nowInZone } from "@app/shared";

/** Rol en el grupo del viaje (`grupo.participants`); `comunidad` no importa `grupo`. */
export type TripRole = "organizer" | "traveler" | "spender" | "viewer" | "guest";

/**
 * Un viaje donde se usó el plan («Usar este plan», `planes.plan_uses`) y del que la persona es o fue
 * miembro: con sus fechas, su zona horaria, su rol y cuándo salió (ISO), si salió.
 * `planVersion` es la versión del plan que copió el viaje, si se sabe.
 */
export type EligibleTrip = {
  tripId: string;
  /** `YYYY-MM-DD`, en `timeZone`. */
  startDate: string;
  endDate: string;
  timeZone: string;
  role: TripRole;
  leftAt: string | null;
  planVersion: number | null;
};

/** Por qué no puede reseñar, cuando lo decide la regla del viaje (spec §2.2.1). */
export type EligibilityDenial = "not_traveled" | "not_started" | "author";

export type Eligibility =
  { allowed: true; trip: EligibleTrip } | { allowed: false; reason: EligibilityDenial };

/** Los roles que viajan: «Solo ver» y las fichas sin cuenta no reseñan. */
const REVIEWING_ROLES: ReadonlySet<TripRole> = new Set(["organizer", "traveler", "spender"]);

/** La fecha `YYYY-MM-DD` del instante `now` (ms) en `timeZone`. */
export function localDate(now: number, timeZone: string): string {
  return nowInZone(timeZone, new Date(now)).date;
}

/**
 * ¿Puede reseñar el plan quien tiene estos viajes? Nunca el autor. Vale un viaje en que viajó (rol
 * que viaja y, si salió, el día de inicio o después, en la zona del viaje) que ya ha empezado en su
 * zona horaria. De los que valen, el que empezó antes. Si ninguno ha empezado aún, `not_started`.
 */
export function canReview(trips: EligibleTrip[], now: number, isAuthor: boolean): Eligibility {
  if (isAuthor) return { allowed: false, reason: "author" };
  const traveled = trips.filter(
    (t) =>
      REVIEWING_ROLES.has(t.role) &&
      (t.leftAt === null || localDate(Date.parse(t.leftAt), t.timeZone) >= t.startDate),
  );
  const started = traveled
    .filter((t) => localDate(now, t.timeZone) >= t.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.tripId.localeCompare(b.tripId));
  const first = started[0];
  if (first) return { allowed: true, trip: first };
  return { allowed: false, reason: traveled.length > 0 ? "not_started" : "not_traveled" };
}

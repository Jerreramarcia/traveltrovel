import type { Trip } from "../domain/trip.js";

/** En esta fase solo el dueño accede a un viaje; los demás casos de uso preguntan siempre aquí. */
export function canAccessTrip(trip: Trip, profileId: string): boolean {
  return trip.ownerProfileId === profileId;
}

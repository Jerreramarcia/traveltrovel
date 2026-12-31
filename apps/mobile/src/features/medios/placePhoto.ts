import type { Coords } from "./exif";

// Colocación de una foto en el móvil, antes de subirla: su fecha da el día del viaje y, si trae
// ubicación, la parada de ese día más cercana a menos de 1 km. Las coordenadas solo se usan aquí.

/** Radio máximo hasta la parada para colocar la foto en ella. */
const MAX_DISTANCE_METERS = 1000;
const EARTH_RADIUS_METERS = 6_371_000;
const DAY_MS = 86_400_000;

/**
 * Cómo se colocó una foto (spec 6b §2.4.3): `gps` si la parada salió por las coordenadas, `time`
 * si la hora solo fijó el día y `manual` si no, o si lo eligió la persona.
 */
export type PlacedBy = "gps" | "time" | "manual";

export type Placement = { dayNumber: number | null; stopId: string | null; placedBy: PlacedBy };

/** Distancia por haversine en metros. */
export function distanceMeters(a: Coords, b: Coords): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Día del viaje de una fecha `YYYY-MM-DD`: días desde `startDate` + 1, solo si cae entre
 * `startDate` y `endDate`; si no, `null`.
 */
export function tripDayOf(
  date: string,
  trip: { startDate: string; endDate: string },
): number | null {
  if (date < trip.startDate || date > trip.endDate) return null;
  return (
    Math.round(
      (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${trip.startDate}T00:00:00Z`)) / DAY_MS,
    ) + 1
  );
}

/**
 * Día y parada de una foto, y cómo se han sacado. Sin fecha o fuera del viaje, `{ null, null }`;
 * con fecha pero sin ubicación o sin parada cercana, su día sin parada.
 */
export function placePhoto(
  photo: { takenAt: string | null; coords: Coords | null },
  trip: { startDate: string; endDate: string },
  stops: { id: string; dayNumber: number; lat: number; lng: number }[],
): Placement {
  if (photo.takenAt === null) return { dayNumber: null, stopId: null, placedBy: "manual" };
  const dayNumber = tripDayOf(photo.takenAt.slice(0, 10), trip);
  if (dayNumber === null) return { dayNumber: null, stopId: null, placedBy: "manual" };
  const { coords } = photo;
  if (coords === null) return { dayNumber, stopId: null, placedBy: "time" };
  let nearest: { id: string; distance: number } | null = null;
  for (const stop of stops) {
    if (stop.dayNumber !== dayNumber) continue;
    const distance = distanceMeters(coords, stop);
    if (distance < MAX_DISTANCE_METERS && (nearest === null || distance < nearest.distance)) {
      nearest = { id: stop.id, distance };
    }
  }
  return nearest === null
    ? { dayNumber, stopId: null, placedBy: "time" }
    : { dayNumber, stopId: nearest.id, placedBy: "gps" };
}

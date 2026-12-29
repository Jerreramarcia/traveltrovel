/**
 * Los días de empezar (desde 1) en los que un plan de `planDays` días cabe entero en un viaje de
 * `tripDays`: los días del plan van seguidos. Un plan sin días o más largo que el viaje no cabe.
 */
export function startDaysThatFit(planDays: number, tripDays: number): number[] {
  if (planDays < 1 || tripDays < planDays) return [];
  return Array.from({ length: tripDays - planDays + 1 }, (_, i) => i + 1);
}

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distancia en kilómetros en línea recta (fórmula de haversine). */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** El punto medio de unas coordenadas (media simple: basta para distancias de ciudad), o `null` sin ellas. */
export function centerOf(
  points: { lat: number; lng: number }[],
): { lat: number; lng: number } | null {
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), {
    lat: 0,
    lng: 0,
  });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

/** Distancia máxima entre centros para decir que el plan es del mismo destino que el viaje. */
export const DESTINATION_MISMATCH_KM = 150;

/** ¿Está el centro de las paradas del plan a más de 150 km del de las paradas del viaje? Sin paradas en el viaje, no. */
export function destinationMismatch(
  planStops: { lat: number; lng: number }[],
  tripStops: { lat: number; lng: number }[],
): boolean {
  const plan = centerOf(planStops);
  const trip = centerOf(tripStops);
  if (!plan || !trip) return false;
  return distanceKm(plan, trip) > DESTINATION_MISMATCH_KM;
}

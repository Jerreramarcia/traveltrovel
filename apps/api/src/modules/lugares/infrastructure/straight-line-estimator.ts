import type { Coordinates, TravelEstimate } from "../domain/place.js";
import type { TravelTimeEstimator } from "../application/ports.js";

const EARTH_RADIUS_METERS = 6371008.8;
/** Las calles no son una recta: se alarga la distancia aérea. */
const DETOUR_FACTOR = 1.3;
const WALK_METERS_PER_MINUTE = 4800 / 60;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

function haversineMeters(a: Coordinates, b: Coordinates): number {
  const h =
    Math.sin(toRadians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(toRadians(a.lat)) *
      Math.cos(toRadians(b.lat)) *
      Math.sin(toRadians(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Traslado a pie: Haversine x 1,3 a 4,8 km/h, minutos hacia arriba y como mínimo 1. */
export class StraightLineEstimator implements TravelTimeEstimator {
  estimate(from: Coordinates, to: Coordinates): Promise<TravelEstimate> {
    const distanceMeters = haversineMeters(from, to) * DETOUR_FACTOR;
    const minutes = Math.max(1, Math.ceil(distanceMeters / WALK_METERS_PER_MINUTE));
    return Promise.resolve({ distanceMeters, minutes, mode: "walk", estimator: "straight-line" });
  }
}

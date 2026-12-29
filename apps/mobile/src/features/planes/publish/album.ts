import type { Trip } from "../../viajes";
import type { Draft, DraftStop } from "./api";

// Las cuentas del álbum de una parada, sin pantallas.

export type Item = Draft["selection"][number];

/** Topes de una parada (los de la API). */
export const STOP_MAX_PHOTOS = 12;
export const STOP_MAX_VIDEOS = 1;

export const itemsOf = (selection: Item[], stopId: string): Item[] =>
  selection.filter((item) => item.stopId === stopId).sort((a, b) => a.position - b.position);

/** La selección con lo de una parada cambiado por `items`, en ese orden. */
export const withStopItems = (selection: Item[], stopId: string, items: Item[]): Item[] => [
  ...selection.filter((item) => item.stopId !== stopId),
  ...items.map((item, position) => ({ ...item, stopId, position })),
];

export const tripItem = (stopId: string, mediaId: string): Item => ({
  stopId,
  source: { kind: "trip", mediaId },
  position: 0,
  people: "none",
});

/** La parada del borrador con su día y su número dentro del día. */
export function findDraftStop(draft: Draft, stopId: string) {
  for (const day of draft.itinerary) {
    const index = day.stops.findIndex((stop) => stop.id === stopId);
    const stop = day.stops[index];
    if (stop !== undefined) return { stop, day: day.day, number: index + 1 };
  }
  return null;
}

const samePlace = (stop: DraftStop, place: Trip["days"][number]["stops"][number]["place"]) =>
  place.name.slice(0, 120) === stop.name && place.lat === stop.lat && place.lng === stop.lng;

/**
 * La parada del viaje de la que sale una del borrador: la que dice `sourceStopId` (`null` si ya no
 * está en el viaje). Los borradores que no lo saben (una versión nueva de un plan antiguo) se
 * reconocen por el nombre y el lugar y, si el mismo sitio sale dos veces, por el orden.
 */
export function tripStopOf(draft: Draft, trip: Trip, stopId: string) {
  const found = findDraftStop(draft, stopId);
  if (found === null) return null;
  const all = trip.days.flatMap((day) =>
    day.stops.map((stop) => ({ dayNumber: day.dayNumber, stopId: stop.id, place: stop.place })),
  );
  const at = ({ dayNumber, stopId: id }: (typeof all)[number]) => ({ dayNumber, stopId: id });
  const source = found.stop.sourceStopId;
  if (source !== null && source !== undefined) {
    const match = all.find((one) => one.stopId === source);
    return match === undefined ? null : at(match);
  }
  const before = draft.itinerary
    .flatMap((day) => day.stops)
    .filter((stop) => stop.name === found.stop.name && stop.lat === found.stop.lat)
    .findIndex((stop) => stop.id === stopId);
  const matches = all.filter((one) => samePlace(found.stop, one.place));
  const match = matches[before] ?? matches[0];
  return match === undefined ? null : at(match);
}

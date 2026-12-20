import type { Stop } from "./trip.js";

/**
 * Orden de las paradas de un día. Regla: las paradas con hora van en orden de hora y las que no
 * tienen hora van donde la persona las puso. Funciones puras: devuelven una lista nueva.
 */

/** Una parada nueva (o cuya hora cambió, y que ya no está en `day`): sin hora, al final. */
export function insertByTime(day: Stop[], stop: Stop): Stop[] {
  const without = day.filter((s) => s.id !== stop.id);
  if (stop.startTime === null) return [...without, stop];
  const time = stop.startTime;
  const next = without.findIndex((s) => s.startTime !== null && s.startTime > time);
  if (next === -1) return [...without, stop];
  return [...without.slice(0, next), stop, ...without.slice(next)];
}

/**
 * Coloca `stop` en `index` (posición final dentro del día; se recorta al final). Si tiene hora y
 * no encaja con la parada con hora anterior o la siguiente, pierde la hora y se queda donde cayó.
 * Las horas iguales encajan.
 */
export function moveStop(day: Stop[], stop: Stop, index: number): Stop[] {
  const rest = day.filter((s) => s.id !== stop.id);
  const at = Math.max(0, Math.min(index, rest.length));
  const time = stop.startTime;
  const previous =
    rest
      .slice(0, at)
      .reverse()
      .find((s) => s.startTime !== null)?.startTime ?? null;
  const next = rest.slice(at).find((s) => s.startTime !== null)?.startTime ?? null;
  const fits =
    time === null || ((previous === null || previous <= time) && (next === null || time <= next));
  const placed = fits ? stop : { ...stop, startTime: null };
  return [...rest.slice(0, at), placed, ...rest.slice(at)];
}

/** `position` 0..n-1 según el orden de la lista. */
export function renumber(day: Stop[]): Stop[] {
  return day.map((stop, position) => ({ ...stop, position }));
}

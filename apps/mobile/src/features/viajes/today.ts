import { minutesUntil, nowAndNext } from "@app/shared";

/**
 * Minutos que quedan para salir y llegar a la hora de la siguiente parada.
 * Negativo si ya habría que haber salido.
 */
export function leaveInMinutes(
  nowTime: string,
  nextStartTime: string,
  travelMinutes: number,
): number {
  return minutesUntil(nowTime, nextStartTime) - travelMinutes;
}

/**
 * Redondea una coordenada a 3 decimales (unos 110 m). Es lo único que sale del teléfono: basta
 * para estimar un traslado a pie y no deja un rastro exacto de dónde estuvo la persona.
 */
export const roundCoordinate = (value: number): number => Math.round(value * 1000) / 1000;

type DayStop = { id: string; startTime: string | null; durationMinutes: number | null };

/**
 * «Ahora» y «Después» de «Hoy». `nowAndNext` corre sobre el día entero (saltar una parada no
 * cambia dónde acaban las demás); una parada saltada nunca es «Ahora». «Después» es por posición:
 * la primera no saltada tras la parada actual o, si no hay, tras la última con hora ya empezada;
 * con o sin hora. Sin ninguna empezada, la primera del día.
 */
export function pickNowAndNext<T extends DayStop>(
  stops: T[],
  time: string,
  skipped: ReadonlySet<string>,
): { current: T | null; next: T | null } {
  const { nowId } = nowAndNext(stops, time);
  const current = stops.find((stop) => stop.id === nowId && !skipped.has(stop.id)) ?? null;
  let anchor = stops.findIndex((stop) => stop.id === nowId);
  if (anchor === -1) {
    stops.forEach((stop, index) => {
      if (stop.startTime !== null && stop.startTime <= time) anchor = index;
    });
  }
  const next = stops.slice(anchor + 1).find((stop) => !skipped.has(stop.id)) ?? null;
  return { current, next };
}

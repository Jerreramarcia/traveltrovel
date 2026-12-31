import { dayMonth } from "../viajes";

/**
 * Los extremos del viaje con el que se reseña (boceto Valorar, «viaje del 14 al 17 oct»): el mes
 * solo se repite si cambia, `28 sep` y `2 oct`.
 */
export function tripRange(startDate: string, endDate: string): { start: string; end: string } {
  const sameMonth = startDate.slice(0, 7) === endDate.slice(0, 7);
  return {
    start: sameMonth ? String(Number(startDate.slice(8, 10))) : dayMonth(startDate),
    end: dayMonth(endDate),
  };
}

/** `oct 2026`: el mes y el año del viaje de una reseña (`YYYY-MM`). */
export function reviewMonth(tripMonth: string): string {
  const month = dayMonth(`${tripMonth}-01`).split(" ")[1] ?? "";
  return `${month} ${tripMonth.slice(0, 4)}`;
}

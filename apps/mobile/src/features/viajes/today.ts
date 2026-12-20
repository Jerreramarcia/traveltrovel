import { minutesUntil } from "@app/shared";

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

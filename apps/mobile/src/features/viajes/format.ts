import { MINOR_UNITS, type Money } from "@app/shared";

// Formato fijo en español, sin `Intl` (en Hermes no es fiable): coma decimal y símbolo detrás.

const SYMBOLS: Record<Money["currency"], string> = { EUR: "€", USD: "US$", GBP: "£", JPY: "¥" };

/** Por encima de esta distancia el traslado se muestra solo como distancia. */
const WALK_MINUTES_LIMIT_METERS = 3000;

const withComma = (value: string) => value.replace(".", ",");

/** El número de un importe, sin símbolo: `12,50`, `6`, `3000`. */
export function formatAmount({ amountMinor, currency }: Money): string {
  const decimals = MINOR_UNITS[currency];
  const major = amountMinor / 10 ** decimals;
  return withComma(Number.isInteger(major) ? String(major) : major.toFixed(decimals));
}

/** `12,50 €`, `6 €`, `3000 ¥`, `9,99 US$`. */
export function formatMoney(money: Money): string {
  return `${formatAmount(money)} ${SYMBOLS[money.currency]}`;
}

/** `≈ 1,2 km · 15 min a pie`; por encima de 3 km solo `≈ 5,4 km`. */
export function formatTravel(
  {
    distanceMeters,
    minutes,
  }: {
    distanceMeters: number;
    minutes: number;
  },
  /** «Hoy» usa siempre los minutos, también por encima de 3 km. */
  { alwaysMinutes = false }: { alwaysMinutes?: boolean } = {},
) {
  const distance =
    distanceMeters < 1000
      ? `${String(Math.round(distanceMeters / 10) * 10)} m`
      : `${withComma(String(Math.round(distanceMeters / 100) / 10))} km`;
  return distanceMeters > WALK_MINUTES_LIMIT_METERS && !alwaysMinutes
    ? `≈ ${distance}`
    : `≈ ${distance} · ${String(minutes)} min a pie`;
}

/** `45 min`, `1 h`, `1 h 30`. */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`;
  const rest = minutes % 60;
  return rest === 0
    ? `${String(minutes / 60)} h`
    : `${String(Math.floor(minutes / 60))} h ${String(rest)}`;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `15:30 – 16:45` con duración, `09:00` sin ella; `null` si la parada no tiene hora. */
export function formatStopTime(startTime: string | null, durationMinutes: number | null) {
  if (startTime === null) return null;
  if (durationMinutes === null) return startTime;
  const [hours = 0, minutes = 0] = startTime.split(":").map(Number);
  // El itinerario es de un día: una parada que cruza la medianoche termina a las 23:59.
  const end = Math.min(hours * 60 + minutes + durationMinutes, 23 * 60 + 59);
  return `${startTime} – ${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
}

import { type Currency, MINOR_UNITS, parseAmount, splitEqually } from "@app/shared";

// Cuentas del formulario de gasto: la estimación del cambio, el tipo para mostrar y la fecha y
// la hora escritas a mano. Ningún importe pasa por `number` con decimales: el tipo es texto y se
// opera con enteros grandes.

const RATE_DECIMALS = 12;

/** Tipo decimal en texto (`0.006152741000`) a entero escalado por 10^12; `null` si no lo es. */
function scaledRate(rate: string): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(rate);
  if (match === null) return null;
  const fraction = (match[2] ?? "").padEnd(RATE_DECIMALS, "0").slice(0, RATE_DECIMALS);
  return BigInt(`${match[1] ?? "0"}${fraction}`);
}

/**
 * Cuánto serían `amountMinor` de `from` en `to` con `rate` (`to` por unidad mayor de `from`),
 * redondeado mitad hacia arriba a la unidad menor de `to`. Es solo una estimación para el
 * formulario: la que vale es la que calcula la API al guardar.
 */
export function estimateConverted(
  amountMinor: number,
  from: Currency,
  rate: string,
  to: Currency,
): number | null {
  const scaled = scaledRate(rate);
  if (scaled === null) return null;
  const numerator = BigInt(amountMinor) * scaled * 10n ** BigInt(MINOR_UNITS[to]);
  const denominator = 10n ** BigInt(MINOR_UNITS[from] + RATE_DECIMALS);
  return Number((numerator * 2n + denominator) / (denominator * 2n));
}

/**
 * El tipo para leerlo: 4 decimales (más si es diminuto, para ver dos cifras) y sin ceros de
 * sobra, con dos como mínimo. `0,0062`, `162,53`, `1,00`.
 */
export function formatRate(rate: string): string {
  const scaled = scaledRate(rate);
  if (scaled === null) return rate;
  for (let decimals = 4; decimals <= RATE_DECIMALS; decimals++) {
    const unit = 10n ** BigInt(RATE_DECIMALS - decimals);
    const rounded = (scaled + unit / 2n) / unit;
    if (rounded >= 10n || decimals === RATE_DECIMALS) {
      const digits = rounded.toString().padStart(decimals + 1, "0");
      const whole = digits.slice(0, digits.length - decimals);
      const fraction = digits
        .slice(digits.length - decimals)
        .replace(/0+$/, "")
        .padEnd(2, "0");
      return `${whole},${fraction}`;
    }
  }
  return rate;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `14/10/2030`, en la zona del móvil. */
export const formatLocalDate = (date: Date): string =>
  `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear())}`;

/** `15:30`, en la zona del móvil. */
export const formatLocalTime = (date: Date): string =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** `dd/mm/aaaa` y `hh:mm` a un instante; `null` si no existe ese día o esa hora. */
export function parseLocalDateTime(dateText: string, timeText: string): Date | null {
  const day = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dateText.trim());
  const time = /^(\d{1,2}):(\d{2})$/.exec(timeText.trim());
  if (day === null || time === null) return null;
  const [, d, m, y] = day.map(Number);
  const [, hours, minutes] = time.map(Number);
  if (d === undefined || m === undefined || y === undefined) return null;
  if (hours === undefined || minutes === undefined) return null;
  const date = new Date(y, m - 1, d, hours, minutes);
  const exact =
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d &&
    date.getHours() === hours &&
    date.getMinutes() === minutes;
  return exact ? date : null;
}

export type SplitMode = "equal" | "exact";

/** Lo que va a la API (`null` si no se puede guardar) y cuánto falta o sobra en los exactos. */
export type SplitResult = {
  /** Importe de cada persona del reparto, en el orden de `order`. */
  shares: { participantId: string; amountMinor: number }[];
  /** Con importes exactos, `total - suma` (positivo: faltan; negativo: sobran). 0 en iguales. */
  difference: number;
  valid: boolean;
};

const ZERO_TEXT = /^[0.,\s]*$/;

/**
 * El reparto de `totalMinor` entre quienes marcó la persona. `order` es el orden de los viajeros:
 * los céntimos que sobran de las partes iguales van a los primeros. En exactos, un campo vacío o
 * en cero deja fuera a esa persona, y uno que no se entiende invalida el reparto.
 */
export function computeSplit({
  mode,
  order,
  included,
  exact,
  totalMinor,
  currency,
}: {
  mode: SplitMode;
  order: string[];
  included: string[];
  exact: Record<string, string>;
  totalMinor: number | null;
  currency: Currency;
}): SplitResult {
  if (mode === "equal") {
    const ids = order.filter((id) => included.includes(id));
    if (totalMinor === null || ids.length === 0) return { shares: [], difference: 0, valid: false };
    const parts = splitEquallyIds(totalMinor, ids);
    return { shares: parts, difference: 0, valid: true };
  }
  const shares: SplitResult["shares"] = [];
  let sum = 0;
  let understood = true;
  for (const id of order) {
    const text = exact[id] ?? "";
    if (ZERO_TEXT.test(text)) continue;
    const amountMinor = parseAmount(text, currency);
    if (amountMinor === null) {
      understood = false;
      continue;
    }
    shares.push({ participantId: id, amountMinor });
    sum += amountMinor;
  }
  if (totalMinor === null) return { shares, difference: 0, valid: false };
  const difference = totalMinor - sum;
  return { shares, difference, valid: understood && difference === 0 && shares.length > 0 };
}

function splitEquallyIds(totalMinor: number, ids: string[]) {
  return splitEqually(totalMinor, ids.length).map((amountMinor, index) => ({
    participantId: ids[index] ?? "",
    amountMinor,
  }));
}

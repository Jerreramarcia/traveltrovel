import { DomainError } from "../domain-error.js";
import { MINOR_UNITS, type Currency } from "../money.js";

/** Decimales del tipo de cambio que se guarda y se envía. */
const RATE_DECIMALS = 12;
const TEN = 10n;

/** Un decimal en texto como entero escalado: `"162.53"` es `{ digits: 16253n, scale: 2 }`. */
type Scaled = { digits: bigint; scale: number };

function parseDecimal(text: string): Scaled {
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new DomainError("RATES_UNAVAILABLE", `Tipo de cambio no válido: ${text}`, 503);
  }
  const [whole = "", fraction = ""] = text.split(".");
  return { digits: BigInt(whole + fraction), scale: fraction.length };
}

/** Cociente redondeado mitad hacia arriba (`numerator` y `denominator` positivos). */
const divideHalfUp = (numerator: bigint, denominator: bigint) =>
  (2n * numerator + denominator) / (2n * denominator);

/** `ratio` entero escalado a 12 decimales, en texto: `162530000000000n` → `"162.530000000000"`. */
function formatRate(scaled: bigint): string {
  const padded = scaled.toString().padStart(RATE_DECIMALS + 1, "0");
  const whole = padded.slice(0, -RATE_DECIMALS);
  return `${whole}.${padded.slice(-RATE_DECIMALS)}`;
}

/**
 * Tipo cruzado `rate[to] / rate[from]` con los tipos del BCE (todos contra EUR, y el euro
 * vale `"1"`): la moneda `to` por unidad mayor de la moneda `from`. Aritmética exacta con
 * `BigInt` sobre los decimales en texto; 12 decimales, mitad hacia arriba.
 */
export function crossRate(
  eurRates: Partial<Record<Currency, string>>,
  from: Currency,
  to: Currency,
): string {
  const rateOf = (currency: Currency) => {
    const text = currency === "EUR" ? (eurRates.EUR ?? "1") : eurRates[currency];
    if (text === undefined) {
      throw new DomainError("RATES_UNAVAILABLE", `No hay tipo de cambio para ${currency}`, 503);
    }
    const parsed = parseDecimal(text);
    if (parsed.digits === 0n) {
      throw new DomainError("RATES_UNAVAILABLE", `Tipo de cambio en 0 para ${currency}`, 503);
    }
    return parsed;
  };
  const source = rateOf(from);
  const target = rateOf(to);
  // (T / 10^ts) / (S / 10^ss), escalado a 10^12.
  const numerator = target.digits * TEN ** BigInt(source.scale + RATE_DECIMALS);
  const denominator = source.digits * TEN ** BigInt(target.scale);
  return formatRate(divideHalfUp(numerator, denominator));
}

/**
 * Convierte un importe en unidades menores de `from` a unidades menores de `to`:
 * `amountMinor × rate × 10^(minor(to) − minor(from))`, con `BigInt` y un solo redondeo
 * (mitad hacia arriba) al final.
 */
export function convert(amountMinor: number, from: Currency, to: Currency, rate: string): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("amountMinor must be a non-negative safe integer");
  }
  const { digits, scale } = parseDecimal(rate);
  const exponent = MINOR_UNITS[to] - MINOR_UNITS[from];
  let numerator = BigInt(amountMinor) * digits;
  let denominator = TEN ** BigInt(scale);
  if (exponent >= 0) numerator *= TEN ** BigInt(exponent);
  else denominator *= TEN ** BigInt(-exponent);
  const result = divideHalfUp(numerator, denominator);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("converted amount is not a safe integer");
  }
  return Number(result);
}

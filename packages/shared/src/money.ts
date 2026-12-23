/**
 * Divisas admitidas: las que publica Frankfurter (BCE). Lista propia de shared: no depende de
 * `@app/contracts`, que la importa de aquí. Las cuatro primeras van en este orden por
 * compatibilidad con lo que ya existía. BGN no está: Bulgaria usa el euro.
 */
export const CURRENCIES = [
  "EUR",
  "USD",
  "GBP",
  "JPY",
  "AUD",
  "BRL",
  "CAD",
  "CHF",
  "CNY",
  "CZK",
  "DKK",
  "HKD",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "ISK",
  "KRW",
  "MXN",
  "MYR",
  "NOK",
  "NZD",
  "PHP",
  "PLN",
  "RON",
  "SEK",
  "SGD",
  "THB",
  "TRY",
  "ZAR",
] as const;

export type Currency = (typeof CURRENCIES)[number];

/** Importe en unidades menores de la divisa (céntimos, o yenes enteros). */
export type Money = { amountMinor: number; currency: Currency };

const WITHOUT_MINOR_UNITS: readonly Currency[] = ["JPY", "KRW", "ISK"];

/** Decimales de cada divisa: JPY, KRW e ISK 0; el resto 2. */
export const MINOR_UNITS = Object.fromEntries(
  CURRENCIES.map((code) => [code, WITHOUT_MINOR_UNITS.includes(code) ? 0 : 2]),
) as Record<Currency, number>;

/** Símbolo de las divisas que tienen uno claro. El resto se muestra con su código ISO. */
export const CURRENCY_SYMBOLS: Partial<Record<Currency, string>> = {
  EUR: "€",
  USD: "US$",
  GBP: "£",
  JPY: "¥",
  AUD: "A$",
  BRL: "R$",
  CAD: "CA$",
  HKD: "HK$",
  ILS: "₪",
  INR: "₹",
  KRW: "₩",
  MXN: "MX$",
  NZD: "NZ$",
  PHP: "₱",
  TRY: "₺",
};

/** Suma por divisa: una entrada por divisa, en orden de primera aparición, sin nulls. */
export function sumByCurrency(items: (Money | null)[]): Money[] {
  const totals = new Map<Currency, number>();
  for (const item of items) {
    if (item === null) continue;
    totals.set(item.currency, (totals.get(item.currency) ?? 0) + item.amountMinor);
  }
  return [...totals].map(([currency, amountMinor]) => ({ amountMinor, currency }));
}

/** Miles con punto cada tres cifras: `1234567` pasa a `1.234.567`. */
const withThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ".");

/**
 * Importe escrito a mano a unidades menores. La parte entera no empieza por 0 salvo que sea exactamente 0. Acepta coma o punto como decimal y el otro como
 * separador de miles (`1.234,56`, `1,234.56`). Con 0 decimales, un punto y tres cifras
 * (`5.600`) es de miles. `null` si no es un número, si queda en 0 o menos o si tiene más
 * decimales que la divisa.
 */
export function parseAmount(text: string, currency: Currency): number | null {
  const value = text.trim();
  if (!/^\d[\d.,]*$/.test(value)) return null;
  const decimals = MINOR_UNITS[currency];
  const lastComma = value.lastIndexOf(",");
  const lastDot = value.lastIndexOf(".");
  const decimalAt = Math.max(lastComma, lastDot);

  let whole = value;
  let fraction = "";
  let thousandsSeparator: "." | "," = ".";
  if (decimalAt >= 0) {
    const separator = value[decimalAt];
    const after = value.slice(decimalAt + 1);
    const onlyDots = separator === "." && lastComma < 0;
    const dotsAreThousands =
      onlyDots && (value.split(".").length > 2 || (decimals === 0 && after.length === 3));
    if (!dotsAreThousands) {
      if (after === "") return null;
      whole = value.slice(0, decimalAt);
      fraction = after;
      thousandsSeparator = separator === "," ? "." : ",";
    }
  }

  const groups = whole.split(thousandsSeparator);
  const [first = "", ...rest] = groups;
  if (groups.length > 1 && !(first.length <= 3 && rest.every((group) => group.length === 3))) {
    return null;
  }
  const digits = groups.join("");
  if (!/^\d+$/.test(digits) || fraction.length > decimals) return null;
  // Sin ceros a la izquierda: `007` o `0.500` en JPY (`0500`) son errores de tecleo.
  if (/^0\d/.test(digits)) return null;

  const amountMinor = Number(groups.join("") + fraction.padEnd(decimals, "0"));
  return Number.isSafeInteger(amountMinor) && amountMinor > 0 ? amountMinor : null;
}

/**
 * El número de un importe, sin símbolo, en español y sin `Intl` (en Hermes no es fiable):
 * `12,50`, `6,00`, `1.800`, `-10,90`. Siempre con los decimales de la divisa.
 */
export function formatAmount({ amountMinor, currency }: Money): string {
  const factor = 10 ** MINOR_UNITS[currency];
  const abs = Math.abs(amountMinor);
  const whole = withThousands(String(Math.floor(abs / factor)));
  const fraction = abs % factor;
  const sign = amountMinor < 0 ? "-" : "";
  if (MINOR_UNITS[currency] === 0) return `${sign}${whole}`;
  return `${sign}${whole},${String(fraction).padStart(MINOR_UNITS[currency], "0")}`;
}

/** `12,50 €`, `6,00 €`, `1.800 ¥`, `9,99 US$`, `12,50 CHF`. */
export function formatMoney(money: Money): string {
  return `${formatAmount(money)} ${CURRENCY_SYMBOLS[money.currency] ?? money.currency}`;
}

/** Parte `totalMinor` en `count` partes enteras; el resto va de una en una a las primeras. */
export function splitEqually(totalMinor: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 1)
    throw new RangeError("count must be a positive integer");
  const base = Math.floor(totalMinor / count);
  const extra = totalMinor - base * count;
  return Array.from({ length: count }, (_, index) => (index < extra ? base + 1 : base));
}

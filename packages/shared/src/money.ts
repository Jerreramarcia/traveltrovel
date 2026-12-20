/** Divisas admitidas. Lista propia de shared: no depende de `@app/contracts`. */
export type Currency = "EUR" | "USD" | "GBP" | "JPY";

/** Importe en unidades menores de la divisa (céntimos, o yenes enteros). */
export type Money = { amountMinor: number; currency: Currency };

/** Decimales de cada divisa: EUR, USD y GBP 2; JPY 0. */
export const MINOR_UNITS: Record<Currency, number> = {
  EUR: 2,
  USD: 2,
  GBP: 2,
  JPY: 0,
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

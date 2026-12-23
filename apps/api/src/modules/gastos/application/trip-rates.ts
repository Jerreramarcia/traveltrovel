import { CURRENCIES, crossRate, type Currency } from "@app/shared";
import type { ExpenseDeps } from "./expense-use-cases.js";
import { loadAccess } from "./trip-participants.js";

/** Los últimos tipos, cruzados a la moneda del viaje: el móvil los guarda para calcular sin red. */
export type TripRatesView = {
  currency: Currency;
  /** Día que publicó el proveedor. */
  date: string;
  /** Moneda del viaje por unidad mayor de cada divisa, 12 decimales; sin las que no publicó. */
  rates: Partial<Record<Currency, string>>;
};

/** Los lee cualquier miembro. Sin tipos de la moneda del viaje, 503 `RATES_UNAVAILABLE`. */
export async function getTripRates(
  deps: Pick<ExpenseDeps, "participants" | "rates" | "now">,
  profileId: string,
  tripId: string,
): Promise<TripRatesView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "read");
  // Hoy en UTC: el proveedor da los últimos publicados (`latest`).
  const { rates, publishedDate } = await deps.rates.eurRatesOn(
    deps.now().toISOString().slice(0, 10),
  );
  const crossed: Partial<Record<Currency, string>> = {};
  for (const currency of CURRENCIES) {
    if (currency !== "EUR" && rates[currency] === undefined) continue;
    crossed[currency] = crossRate(rates, currency, access.currency);
  }
  return { currency: access.currency, date: publishedDate, rates: crossed };
}

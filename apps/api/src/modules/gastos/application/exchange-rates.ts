import type { Currency } from "@app/shared";

/** Tipos de cambio contra EUR de un día, con el día que los publicó el proveedor. */
export type EurRates = {
  /**
   * Unidades de cada divisa por 1 EUR, en texto decimal. `EUR` vale `"1"`. Puede faltar alguna
   * divisa si el proveedor la omite: convertir desde o hacia ella da 503 (`crossRate`).
   */
  rates: Partial<Record<Currency, string>>;
  /** Puede ser anterior al día pedido (fines de semana y festivos). */
  publishedDate: string;
};

export interface ExchangeRates {
  /** Lanza `DomainError("RATES_UNAVAILABLE", …, 503)` si no hay tipos para ese día. */
  eurRatesOn(date: string /* YYYY-MM-DD */): Promise<EurRates>;
}

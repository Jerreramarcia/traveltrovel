import { CURRENCIES, DomainError, type Currency } from "@app/shared";
import type { EurRates, ExchangeRates } from "../application/exchange-rates.js";

const DEFAULT_RATES = Object.fromEntries(CURRENCIES.map((c) => [c, "1"])) as Record<
  Currency,
  string
>;

/** Tipos de cambio fijos, para tests. Apunta las fechas pedidas y puede fallar a demanda. */
export class InMemoryExchangeRates implements ExchangeRates {
  readonly requested: string[] = [];
  private failing = false;
  private readonly rates: Record<Currency, string>;

  /** Sin `publishedDate`, publica el mismo día que se pide. */
  constructor(
    rates: Partial<Record<Currency, string>> = {},
    private readonly publishedDate?: string,
  ) {
    this.rates = { ...DEFAULT_RATES, ...rates, EUR: "1" };
  }

  failWith503(): void {
    this.failing = true;
  }

  eurRatesOn(date: string): Promise<EurRates> {
    this.requested.push(date);
    if (this.failing) {
      return Promise.reject(
        new DomainError("RATES_UNAVAILABLE", "No hay tipos de cambio disponibles.", 503),
      );
    }
    return Promise.resolve({
      rates: { ...this.rates },
      publishedDate: this.publishedDate ?? date,
    });
  }
}

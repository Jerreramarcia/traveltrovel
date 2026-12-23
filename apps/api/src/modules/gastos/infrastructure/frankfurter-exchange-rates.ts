import { CURRENCIES, DomainError, type Currency } from "@app/shared";
import type { EurRates, ExchangeRates } from "../application/exchange-rates.js";
import type { ExpenseRepository } from "../application/expense-repository.js";

export type FrankfurterOptions = {
  baseUrl: string;
  fetch: typeof fetch;
  /** Solo se usan `getRates` y `putRates`. */
  repo: Pick<ExpenseRepository, "getRates" | "putRates">;
  /** Hoy en UTC, `YYYY-MM-DD`. */
  today: () => string;
  timeoutMs: number;
};

const unavailable = (message = "No hay tipos de cambio disponibles.") =>
  new DomainError("RATES_UNAVAILABLE", message, 503);

/**
 * Tipos del BCE vía Frankfurter, siempre con base EUR. Un día anterior a hoy no cambia, así que
 * se guarda; hoy o el futuro se piden como `latest` y no se guardan: el BCE publica a media tarde
 * y guardaría el tipo de ayer como el de hoy para siempre.
 */
export class FrankfurterExchangeRates implements ExchangeRates {
  constructor(private readonly options: FrankfurterOptions) {}

  async eurRatesOn(date: string): Promise<EurRates> {
    const { repo, today } = this.options;
    const stored = await repo.getRates(date);
    if (stored) {
      const rates = completeRates(stored.rates);
      if (rates) return { rates, publishedDate: stored.publishedDate };
    }

    const isPast = date < today();
    const fetched = await this.fetchRates(isPast ? date : "latest");
    if (isPast) await repo.putRates(date, fetched.rates, fetched.publishedDate);
    return fetched;
  }

  private async fetchRates(path: string): Promise<EurRates> {
    const { baseUrl, timeoutMs } = this.options;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    try {
      const response = await this.options.fetch(`${baseUrl}/${path}?base=EUR`, {
        signal: controller.signal,
      });
      if (!response.ok) throw unavailable();
      const json: unknown = await response.json();
      return parseResponse(json);
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Las 31 divisas con su texto, o `null` si falta alguna. EUR es la base y vale `"1"`. */
function completeRates(source: Record<string, string>): Record<Currency, string> | null {
  const out: Partial<Record<Currency, string>> = {};
  for (const currency of CURRENCIES) {
    const value = currency === "EUR" ? "1" : source[currency];
    if (typeof value !== "string" || value === "") return null;
    out[currency] = value;
  }
  return out as Record<Currency, string>;
}

function parseResponse(json: unknown): EurRates {
  if (typeof json !== "object" || json === null) throw unavailable();
  const { date, rates } = json as { date?: unknown; rates?: unknown };
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw unavailable();
  if (typeof rates !== "object" || rates === null) throw unavailable();
  // Los tipos del BCE llevan hasta 5 decimales: `String(n)` conserva todos los dígitos.
  const asText: Record<string, string> = {};
  for (const [code, value] of Object.entries(rates)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      asText[code] = String(value);
    }
  }
  const complete = completeRates(asText);
  if (!complete) throw unavailable("Faltan divisas en la respuesta del proveedor.");
  return { rates: complete, publishedDate: date };
}

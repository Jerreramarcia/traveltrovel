import { convert, crossRate, DomainError } from "@app/shared";
import type { ExchangeRates } from "./exchange-rates.js";
import type { ExpenseRepository } from "./expense-repository.js";
import type { TripParticipants } from "./trip-participants.js";

/**
 * El puerto `TripBudget` de `planes` (el gasto real por persona y día, en euros). `planes` define el
 * tipo; aquí basta con la misma forma, porque `gastos` no importa `planes`.
 */
export type TripBudget = {
  perPersonPerDay(tripId: string): Promise<number | null>;
};

/**
 * Gasto del viaje entre las personas que ha tenido y los días que dura, en euros redondeados. `null`
 * si no hay gastos, no se sabe cuántos días dura o no hay tipos de cambio para pasarlo a euros.
 * No decide quién puede pedirlo: eso es de `planes`.
 */
export function createTripBudget(deps: {
  repo: Pick<ExpenseRepository, "listExpenses">;
  participants: Pick<TripParticipants, "list" | "tripInfo">;
  rates: ExchangeRates;
  /** Días que dura el viaje; `null` si ya no existe. */
  tripDays(tripId: string): Promise<number | null>;
  now(): Date;
}): TripBudget {
  return {
    async perPersonPerDay(tripId) {
      const [info, expenses, people, days] = await Promise.all([
        deps.participants.tripInfo(tripId),
        deps.repo.listExpenses(tripId),
        deps.participants.list(tripId),
        deps.tripDays(tripId),
      ]);
      if (!info || expenses.length === 0 || people.length === 0 || !days || days < 1) return null;
      const total = expenses.reduce((sum, e) => sum + e.converted.amountMinor, 0);
      let eurMinor = total;
      if (info.currency !== "EUR") {
        try {
          const { rates } = await deps.rates.eurRatesOn(deps.now().toISOString().slice(0, 10));
          eurMinor = convert(total, info.currency, "EUR", crossRate(rates, info.currency, "EUR"));
        } catch (error) {
          if (error instanceof DomainError && error.code === "RATES_UNAVAILABLE") return null;
          throw error;
        }
      }
      return Math.round(eurMinor / 100 / people.length / days);
    },
  };
}

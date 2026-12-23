import type { Currency } from "@app/shared";
import { createEventBus } from "../../../platform/events.js";
import type { DomainEvent } from "@app/shared";
import type { ExpenseDeps } from "../application/expense-use-cases.js";
import { InMemoryExchangeRates } from "../infrastructure/in-memory-exchange-rates.js";
import { InMemoryReceiptOcr } from "../infrastructure/in-memory-receipt-ocr.js";
import { InMemoryExpenseRepository } from "../infrastructure/in-memory-expense-repository.js";
import { FakeTripParticipants } from "./fake-trip-participants.js";

export const TRIP_ID = "30000000-0000-4000-8000-000000000001";
export const NOW = new Date("2026-12-20T12:00:00.000Z");

/**
 * Un viaje de 3 personas (Ana organiza, Luis viaja, Marta es una persona sin cuenta) con todo en
 * memoria. `clock.now` gobierna el reloj de los casos de uso.
 */
export function setupGastos(
  options: { currency?: Currency; rates?: Partial<Record<Currency, string>> } = {},
) {
  const participants = new FakeTripParticipants();
  participants.addTrip(TRIP_ID, "Kioto", options.currency ?? "EUR");
  const ana = participants.add(TRIP_ID, "Ana", "organizer");
  const luis = participants.add(TRIP_ID, "Luis", "traveler");
  const marta = participants.add(TRIP_ID, "Marta", "guest");
  const repo = new InMemoryExpenseRepository();
  const rates = new InMemoryExchangeRates({
    JPY: "162.530000000000",
    USD: "1.100000000000",
    ...options.rates,
  });
  const ocr = new InMemoryReceiptOcr();
  const events = createEventBus();
  const published: DomainEvent[] = [];
  for (const type of ["gastos.ExpenseAdded", "gastos.PaymentReminded"]) {
    events.subscribe(type, (e) => {
      published.push(e);
      return Promise.resolve();
    });
  }
  const clock = { now: NOW.getTime() };
  let ids = 0;
  const deps: ExpenseDeps = {
    repo,
    participants,
    rates,
    events,
    newId: () => `40000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(clock.now),
  };
  return { deps, participants, repo, rates, ocr, published, clock, ana, luis, marta };
}

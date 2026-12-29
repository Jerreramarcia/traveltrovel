import { describe, expect, it } from "vitest";
import type { Expense } from "../domain/expense.js";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import { createTripBudget } from "./trip-budget.js";

const expense = (id: string, amountMinor: number, currency: "EUR" | "JPY" = "EUR"): Expense => ({
  id,
  tripId: TRIP_ID,
  version: 1,
  description: "Cena",
  category: "food",
  amount: { amountMinor, currency },
  converted: { amountMinor, currency },
  rate: null,
  rateDate: null,
  rateSource: "provider",
  spentAt: new Date("2026-12-19T20:00:00Z"),
  paidBy: "p",
  stopId: null,
  splitMode: "equal",
  shares: [],
  createdBy: "p",
  updatedBy: null,
  createdAt: new Date("2026-12-19T20:00:00Z"),
  updatedAt: new Date("2026-12-19T20:00:00Z"),
});

const budgetOf = (ctx: ReturnType<typeof setupGastos>, days: number | null = 4) =>
  createTripBudget({
    repo: ctx.repo,
    participants: ctx.participants,
    rates: ctx.rates,
    tripDays: () => Promise.resolve(days),
    now: () => new Date(ctx.clock.now),
  });

describe("createTripBudget", () => {
  it("divide el gasto entre las personas del viaje y sus días, en euros redondeados", async () => {
    const ctx = setupGastos();
    // 3 personas y 4 días; 300 + 180 = 480 € → 40 € por persona y día.
    await ctx.repo.insertExpense(expense("40000000-0000-4000-8000-0000000000e1", 30_000));
    await ctx.repo.insertExpense(expense("40000000-0000-4000-8000-0000000000e2", 18_000));
    expect(await budgetOf(ctx).perPersonPerDay(TRIP_ID)).toBe(40);
  });

  it("pasa a euros con los tipos del día si el viaje es de otra moneda", async () => {
    const ctx = setupGastos({ currency: "JPY" });
    // 195 036 JPY / 162,53 = 1 200 €; 3 personas × 4 días = 100 €.
    await ctx.repo.insertExpense(expense("40000000-0000-4000-8000-0000000000e3", 195_036, "JPY"));
    expect(await budgetOf(ctx).perPersonPerDay(TRIP_ID)).toBe(100);
  });

  it("da null sin gastos, sin días o sin tipos de cambio", async () => {
    const ctx = setupGastos({ currency: "JPY" });
    expect(await budgetOf(ctx).perPersonPerDay(TRIP_ID)).toBeNull();
    await ctx.repo.insertExpense(expense("40000000-0000-4000-8000-0000000000e4", 195_036, "JPY"));
    expect(await budgetOf(ctx, null).perPersonPerDay(TRIP_ID)).toBeNull();
    ctx.rates.failWith503();
    expect(await budgetOf(ctx).perPersonPerDay(TRIP_ID)).toBeNull();
  });
});

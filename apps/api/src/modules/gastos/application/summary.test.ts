import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import { createExpense, type ExpenseInput } from "./expense-use-cases.js";
import { recordSettlement } from "./settlement-use-cases.js";
import { getBalances, getSummary, summaryText } from "./summary.js";

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

type Ctx = ReturnType<typeof setupGastos>;

const dinner = (ctx: Ctx, overrides: Partial<ExpenseInput> = {}): ExpenseInput => ({
  description: "Cena",
  category: "food",
  amount: { amountMinor: 3000, currency: "EUR" },
  spentAt: new Date("2026-12-19T20:00:00.000Z"),
  paidBy: ctx.ana.id,
  stopId: null,
  split: { mode: "equal", participants: [ctx.ana.id, ctx.luis.id, ctx.marta.id] },
  ...overrides,
});

describe("getBalances", () => {
  it("gives signed balances that add up to 0, the transfers and the payments", async () => {
    const ctx = setupGastos();
    await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, dinner(ctx));
    await recordSettlement(ctx.deps, ctx.luis.profileId as string, TRIP_ID, {
      from: ctx.luis.id,
      to: ctx.ana.id,
      amountMinor: 400,
      method: "cash",
    });
    const b = await getBalances(ctx.deps, ctx.luis.profileId as string, TRIP_ID);
    expect(b.currency).toBe("EUR");
    expect(b.total).toEqual({ amountMinor: 3000, currency: "EUR" });
    expect(b.myShare).toEqual({ amountMinor: 1000, currency: "EUR" });
    expect(b.people.map((p) => [p.name, p.kind, p.active, p.balance.amountMinor])).toEqual([
      ["Ana", "member", true, 1600],
      ["Luis", "member", true, -600],
      ["Marta", "guest", true, -1000],
    ]);
    expect(b.people.reduce((acc, p) => acc + p.balance.amountMinor, 0)).toBe(0);
    expect(b.transfers).toEqual([
      { from: ctx.marta.id, to: ctx.ana.id, amount: { amountMinor: 1000, currency: "EUR" } },
      { from: ctx.luis.id, to: ctx.ana.id, amount: { amountMinor: 600, currency: "EUR" } },
    ]);
    expect(b.settlements).toHaveLength(1);
    expect(b.settlements[0]?.createdBy.name).toBe("Luis");
  });

  it("keeps someone who left while they still owe, and drops them once at 0", async () => {
    const ctx = setupGastos();
    await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, dinner(ctx));
    ctx.participants.leave(TRIP_ID, ctx.luis.id);
    const profile = ctx.ana.profileId as string;
    let b = await getBalances(ctx.deps, profile, TRIP_ID);
    expect(b.people.find((p) => p.name === "Luis")).toMatchObject({
      active: false,
      balance: { amountMinor: -1000 },
    });
    await recordSettlement(ctx.deps, profile, TRIP_ID, {
      from: ctx.luis.id,
      to: ctx.ana.id,
      amountMinor: 1000,
      method: "transfer",
    });
    b = await getBalances(ctx.deps, profile, TRIP_ID);
    expect(b.people.map((p) => p.name)).toEqual(["Ana", "Marta"]);
  });

  it("any member reads it (viewer included); an outsider gets 404", async () => {
    const ctx = setupGastos();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    expect(await code(getBalances(ctx.deps, viewer.profileId as string, TRIP_ID))).toBe("ok");
    expect(await code(getBalances(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID))).toBe(
      "404 NOT_FOUND",
    );
  });
});

describe("getSummary", () => {
  const seed = async (ctx: Ctx) => {
    const profile = ctx.ana.profileId as string;
    // now = 2026-12-20T12:00Z.
    const at = (iso: string, amountMinor: number, category: ExpenseInput["category"]) =>
      createExpense(
        ctx.deps,
        profile,
        TRIP_ID,
        dinner(ctx, {
          spentAt: new Date(iso),
          amount: { amountMinor, currency: "EUR" },
          category,
        }),
      );
    await at("2026-12-20T20:00:00.000Z", 1000, "food");
    await at("2026-12-20T05:00:00.000Z", 2000, "transport");
    await at("2026-12-21T01:00:00.000Z", 4000, "food");
    await at("2026-12-10T10:00:00.000Z", 500, "lodging");
    return profile;
  };

  it("totals, by category, my balance and the last 5", async () => {
    const ctx = setupGastos();
    const profile = await seed(ctx);
    for (let i = 0; i < 3; i++) {
      await createExpense(
        ctx.deps,
        profile,
        TRIP_ID,
        dinner(ctx, { description: `Extra ${String(i)}` }),
      );
    }
    const s = await getSummary(ctx.deps, profile, TRIP_ID, "UTC");
    expect(s.currency).toBe("EUR");
    expect(s.total).toEqual({ amountMinor: 7500 + 9000, currency: "EUR" });
    expect(s.byCategory).toEqual([
      { category: "food", total: { amountMinor: 5000 + 9000, currency: "EUR" } },
      { category: "transport", total: { amountMinor: 2000, currency: "EUR" } },
      { category: "lodging", total: { amountMinor: 500, currency: "EUR" } },
    ]);
    // Ana pagó todo (16.500) y le tocan 334 + 667 + 1.334 + 167 + 3 x 1.000: los céntimos sobrantes van a ella, la primera.
    expect(s.myBalance).toEqual({ amountMinor: 16_500 - 5502, currency: "EUR" });
    expect(s.recent).toHaveLength(5);
    expect(s.recent[0]?.spentAt.getTime()).toBeGreaterThanOrEqual(
      s.recent[4]?.spentAt.getTime() ?? 0,
    );
  });

  it("a negative myBalance is possible (the one who owes)", async () => {
    const ctx = setupGastos();
    await seed(ctx);
    const s = await getSummary(ctx.deps, ctx.luis.profileId as string, TRIP_ID, "UTC");
    expect(s.myBalance.amountMinor).toBeLessThan(0);
  });

  // Foco de revisión, caso 5.
  it("counts today in the zone of the device: Kiritimati (UTC+14) is already on the 21st", async () => {
    const ctx = setupGastos();
    const profile = await seed(ctx);
    const utc = await getSummary(ctx.deps, profile, TRIP_ID, "UTC");
    const kiritimati = await getSummary(ctx.deps, profile, TRIP_ID, "Pacific/Kiritimati");
    // UTC, 20 dic: 1000 + 2000. Kiritimati, 21 dic: 1000 (10:00 del 21) + 4000 (15:00 del 21).
    expect(utc.today.amountMinor).toBe(3000);
    expect(kiritimati.today.amountMinor).toBe(5000);
  });

  it("400 INVALID_REQUEST for a zone that does not exist or an empty one", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    expect(await code(getSummary(ctx.deps, profile, TRIP_ID, "Mars/Base"))).toBe(
      "400 INVALID_REQUEST",
    );
    expect(await code(getSummary(ctx.deps, profile, TRIP_ID, ""))).toBe("400 INVALID_REQUEST");
  });

  it("any member reads it (viewer included); an outsider gets 404", async () => {
    const ctx = setupGastos();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    expect(await code(getSummary(ctx.deps, viewer.profileId as string, TRIP_ID, "UTC"))).toBe("ok");
    expect(
      await code(getSummary(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID, "UTC")),
    ).toBe("404 NOT_FOUND");
  });
});

describe("summaryText", () => {
  it("is a fixed Spanish text for a trip of 3 people", async () => {
    const ctx = setupGastos();
    await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, dinner(ctx));
    const text = await summaryText(ctx.deps, ctx.ana.profileId as string, TRIP_ID);
    expect(text).toBe(
      [
        "Kioto",
        "Total: 30,00 €",
        "",
        "Ana: +20,00 €",
        "Luis: -10,00 €",
        "Marta: -10,00 €",
        "",
        "Quién paga a quién:",
        "Luis paga 10,00 € a Ana",
        "Marta paga 10,00 € a Ana",
      ].join("\n"),
    );
  });

  it("says nobody owes anything when everything is even", async () => {
    const ctx = setupGastos();
    const text = await summaryText(ctx.deps, ctx.ana.profileId as string, TRIP_ID);
    expect(text).toBe(
      [
        "Kioto",
        "Total: 0,00 €",
        "",
        "Ana: 0,00 €",
        "Luis: 0,00 €",
        "Marta: 0,00 €",
        "",
        "Quién paga a quién:",
        "Nadie debe nada.",
      ].join("\n"),
    );
  });

  it("a viewer gets 403 (it is a share action), an outsider 404", async () => {
    const ctx = setupGastos();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    expect(await code(summaryText(ctx.deps, viewer.profileId as string, TRIP_ID))).toBe(
      "403 FORBIDDEN",
    );
    expect(await code(summaryText(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID))).toBe(
      "404 NOT_FOUND",
    );
  });
});

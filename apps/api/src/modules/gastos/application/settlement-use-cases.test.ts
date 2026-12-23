import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import type { PaymentReminded } from "../domain/events.js";
import { createExpense, type ExpenseInput } from "./expense-use-cases.js";
import { recordSettlement, remind, undoSettlement } from "./settlement-use-cases.js";

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

/** Ana paga 30,00 € entre los tres: Luis y Marta le deben 10,00 € cada uno. */
async function withDebts() {
  const ctx = setupGastos();
  const dinner: ExpenseInput = {
    description: "Cena",
    category: "food",
    amount: { amountMinor: 3000, currency: "EUR" },
    spentAt: new Date("2026-12-19T20:00:00.000Z"),
    paidBy: ctx.ana.id,
    stopId: null,
    split: { mode: "equal", participants: [ctx.ana.id, ctx.luis.id, ctx.marta.id] },
  };
  await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, dinner);
  ctx.published.length = 0;
  return ctx;
}

describe("recordSettlement and undoSettlement", () => {
  it("records a payment in the trip currency, by the actor, and undoes it", async () => {
    const ctx = await withDebts();
    const s = await recordSettlement(ctx.deps, ctx.luis.profileId as string, TRIP_ID, {
      from: ctx.luis.id,
      to: ctx.ana.id,
      amountMinor: 400,
      method: "cash",
    });
    expect(s).toMatchObject({
      from: ctx.luis.id,
      to: ctx.ana.id,
      amount: { amountMinor: 400, currency: "EUR" },
      method: "cash",
      createdBy: { participantId: ctx.luis.id, name: "Luis" },
    });
    expect(await ctx.repo.listSettlements(TRIP_ID)).toHaveLength(1);
    await undoSettlement(ctx.deps, ctx.ana.profileId as string, TRIP_ID, s.id);
    expect(await ctx.repo.listSettlements(TRIP_ID)).toEqual([]);
  });

  it("rejects from = to (400) and amounts that are not above 0 (400)", async () => {
    const ctx = await withDebts();
    const profile = ctx.ana.profileId as string;
    const base = { from: ctx.luis.id, to: ctx.ana.id, amountMinor: 100, method: "cash" } as const;
    expect(
      await code(recordSettlement(ctx.deps, profile, TRIP_ID, { ...base, to: ctx.luis.id })),
    ).toBe("400 INVALID_REQUEST");
    expect(
      await code(recordSettlement(ctx.deps, profile, TRIP_ID, { ...base, amountMinor: 0 })),
    ).toBe("400 INVALID_REQUEST");
  });

  it("accepts people who left, but not people outside the trip (422)", async () => {
    const ctx = await withDebts();
    ctx.participants.leave(TRIP_ID, ctx.luis.id);
    const profile = ctx.ana.profileId as string;
    const base = { from: ctx.luis.id, to: ctx.ana.id, amountMinor: 100, method: "cash" } as const;
    expect(await code(recordSettlement(ctx.deps, profile, TRIP_ID, base))).toBe("ok");
    expect(
      await code(
        recordSettlement(ctx.deps, profile, TRIP_ID, {
          ...base,
          to: "50000000-0000-4000-8000-000000000001",
        }),
      ),
    ).toBe("422 PARTICIPANT_NOT_ACTIVE");
  });

  it("viewer 403, outsider 404 on both", async () => {
    const ctx = await withDebts();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    const body = { from: ctx.luis.id, to: ctx.ana.id, amountMinor: 100, method: "cash" } as const;
    const s = await recordSettlement(ctx.deps, ctx.ana.profileId as string, TRIP_ID, body);
    const outsider = "99999999-0000-4000-8000-000000000000";
    expect(await code(recordSettlement(ctx.deps, viewer.profileId as string, TRIP_ID, body))).toBe(
      "403 FORBIDDEN",
    );
    expect(await code(recordSettlement(ctx.deps, outsider, TRIP_ID, body))).toBe("404 NOT_FOUND");
    expect(await code(undoSettlement(ctx.deps, viewer.profileId as string, TRIP_ID, s.id))).toBe(
      "403 FORBIDDEN",
    );
    expect(await code(undoSettlement(ctx.deps, outsider, TRIP_ID, s.id))).toBe("404 NOT_FOUND");
    expect(
      await code(
        undoSettlement(
          ctx.deps,
          ctx.ana.profileId as string,
          TRIP_ID,
          "60000000-0000-4000-8000-000000000000",
        ),
      ),
    ).toBe("404 NOT_FOUND");
  });
});

describe("remind", () => {
  const ask = (ctx: Awaited<ReturnType<typeof withDebts>>, from: string, to: string, by = "ana") =>
    remind(ctx.deps, (by === "ana" ? ctx.ana : ctx.luis).profileId as string, TRIP_ID, {
      from,
      to,
    });

  it("publishes PaymentReminded for the debtor, with the amount owed", async () => {
    const ctx = await withDebts();
    await ask(ctx, ctx.luis.id, ctx.ana.id);
    const event = ctx.published[0] as PaymentReminded;
    expect(event).toMatchObject({
      type: "gastos.PaymentReminded",
      tripId: TRIP_ID,
      tripName: "Kioto",
      debtorProfileId: ctx.luis.profileId,
      creditorName: "Ana",
      creditorProfileId: ctx.ana.profileId,
      amount: { amountMinor: 1000, currency: "EUR" },
      actorProfileId: ctx.ana.profileId,
      actorName: "Ana",
    });
  });

  it("a second reminder for the same debt within a day is 429, whoever sends it", async () => {
    const ctx = await withDebts();
    await ask(ctx, ctx.luis.id, ctx.ana.id);
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id))).toBe("429 REMINDER_TOO_SOON");
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id, "luis"))).toBe("429 REMINDER_TOO_SOON");
    expect(ctx.published).toHaveLength(1);
    ctx.clock.now += 24 * 60 * 60 * 1000 + 1;
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id))).toBe("ok");
  });

  it("409 NO_PENDING_DEBT for a person without an account, and for who owes nothing", async () => {
    const ctx = await withDebts();
    expect(await code(ask(ctx, ctx.marta.id, ctx.ana.id))).toBe("409 NO_PENDING_DEBT");
    expect(await code(ask(ctx, ctx.ana.id, ctx.luis.id))).toBe("409 NO_PENDING_DEBT");
    expect(ctx.published).toEqual([]);
    // Sin consumir el cupo del día: la deuda de verdad sigue pudiéndose recordar.
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id))).toBe("ok");
  });

  it("409 once the debt is paid; 422 for someone outside the trip or who left", async () => {
    const ctx = await withDebts();
    await recordSettlement(ctx.deps, ctx.ana.profileId as string, TRIP_ID, {
      from: ctx.luis.id,
      to: ctx.ana.id,
      amountMinor: 1000,
      method: "cash",
    });
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id))).toBe("409 NO_PENDING_DEBT");
    expect(await code(ask(ctx, "50000000-0000-4000-8000-000000000001", ctx.ana.id))).toBe(
      "422 PARTICIPANT_NOT_ACTIVE",
    );
    ctx.participants.leave(TRIP_ID, ctx.luis.id);
    expect(await code(ask(ctx, ctx.luis.id, ctx.ana.id))).toBe("422 PARTICIPANT_NOT_ACTIVE");
  });

  it("viewer 403, outsider 404", async () => {
    const ctx = await withDebts();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    const body = { from: ctx.luis.id, to: ctx.ana.id };
    expect(await code(remind(ctx.deps, viewer.profileId as string, TRIP_ID, body))).toBe(
      "403 FORBIDDEN",
    );
    expect(
      await code(remind(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID, body)),
    ).toBe("404 NOT_FOUND");
  });
});

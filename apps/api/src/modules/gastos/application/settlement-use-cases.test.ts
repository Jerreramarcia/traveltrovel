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
    // Idempotente: un pago que no existe (o ya se deshizo) da igual para quien es miembro.
    expect(
      await code(
        undoSettlement(
          ctx.deps,
          ctx.ana.profileId as string,
          TRIP_ID,
          "60000000-0000-4000-8000-000000000000",
        ),
      ),
    ).toBe("ok");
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

describe("settlements: client ids, recordedAt and possible duplicates", () => {
  const CLIENT_ID = "01900000-0000-7000-8000-000000000002";
  const HOUR = 60 * 60 * 1000;
  const body = (ctx: Awaited<ReturnType<typeof withDebts>>) =>
    ({ from: ctx.luis.id, to: ctx.ana.id, amountMinor: 400, method: "cash" }) as const;

  it("the same id twice records one payment and answers the same; another amount is 409 ID_CONFLICT", async () => {
    const ctx = await withDebts();
    const profile = ctx.luis.profileId as string;
    const recordedAt = new Date("2026-12-20T08:00:00.000Z");
    const first = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      id: CLIENT_ID,
      recordedAt,
    });
    expect(first).toMatchObject({ id: CLIENT_ID, recordedAt, possibleDuplicateOf: [] });
    ctx.clock.now += 60_000;
    const again = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      id: CLIENT_ID,
      recordedAt,
    });
    expect(again).toEqual(first);
    expect(await ctx.repo.listSettlements(TRIP_ID)).toHaveLength(1);
    expect(
      await code(
        recordSettlement(ctx.deps, profile, TRIP_ID, {
          ...body(ctx),
          amountMinor: 401,
          id: CLIENT_ID,
        }),
      ),
    ).toBe("409 ID_CONFLICT");
    expect(
      await code(
        recordSettlement(ctx.deps, ctx.ana.profileId as string, TRIP_ID, {
          ...body(ctx),
          id: CLIENT_ID,
          recordedAt,
        }),
      ),
    ).toBe("409 ID_CONFLICT");
  });

  it("recordedAt more than 1 day ahead of now is 400 INVALID_REQUEST (a clock off by hours is fine)", async () => {
    const ctx = await withDebts();
    const profile = ctx.luis.profileId as string;
    const now = ctx.deps.now().getTime();
    expect(
      await code(
        recordSettlement(ctx.deps, profile, TRIP_ID, {
          ...body(ctx),
          recordedAt: new Date(now + 24 * HOUR + 1000),
        }),
      ),
    ).toBe("400 INVALID_REQUEST");
    expect(await ctx.repo.listSettlements(TRIP_ID)).toEqual([]);
    expect(
      await code(
        recordSettlement(ctx.deps, profile, TRIP_ID, {
          ...body(ctx),
          recordedAt: new Date(now + 24 * HOUR),
        }),
      ),
    ).toBe("ok");
  });

  it("without recordedAt it is now; a retry without it is still the same payment", async () => {
    const ctx = await withDebts();
    const profile = ctx.luis.profileId as string;
    const first = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      id: CLIENT_ID,
    });
    expect(first.recordedAt).toEqual(ctx.deps.now());
    ctx.clock.now += 60_000;
    expect(
      await recordSettlement(ctx.deps, profile, TRIP_ID, { ...body(ctx), id: CLIENT_ID }),
    ).toEqual(first);
  });

  it("marks the same pair and amount within 24 h of recordedAt, not later nor another pair", async () => {
    const ctx = await withDebts();
    const profile = ctx.ana.profileId as string;
    const at = (ms: number) => new Date(Date.parse("2026-12-20T08:00:00.000Z") + ms);
    const first = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      recordedAt: at(0),
    });
    expect(first.possibleDuplicateOf).toEqual([]);
    const repeated = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      recordedAt: at(24 * HOUR - 1),
    });
    expect(repeated.possibleDuplicateOf).toEqual([first.id]);
    const later = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      recordedAt: at(-24 * HOUR),
    });
    expect(later.possibleDuplicateOf).toEqual([]);
    const otherPair = await recordSettlement(ctx.deps, profile, TRIP_ID, {
      ...body(ctx),
      from: ctx.marta.id,
      recordedAt: at(0),
    });
    expect(otherPair.possibleDuplicateOf).toEqual([]);
  });

  it("undoing twice succeeds twice", async () => {
    const ctx = await withDebts();
    const profile = ctx.ana.profileId as string;
    const s = await recordSettlement(ctx.deps, profile, TRIP_ID, body(ctx));
    expect(await code(undoSettlement(ctx.deps, profile, TRIP_ID, s.id))).toBe("ok");
    expect(await code(undoSettlement(ctx.deps, profile, TRIP_ID, s.id))).toBe("ok");
    expect(await ctx.repo.listSettlements(TRIP_ID)).toEqual([]);
  });

  it("a payment of another trip is not undone from this one", async () => {
    const ctx = await withDebts();
    const other = "30000000-0000-4000-8000-000000000002";
    ctx.participants.addTrip(other);
    const someone = ctx.participants.add(other, "Otra", "organizer");
    const guest = ctx.participants.add(other, "Pepa", "guest");
    const foreign = await recordSettlement(ctx.deps, someone.profileId as string, other, {
      from: guest.id,
      to: someone.id,
      amountMinor: 100,
      method: "cash",
    });
    await undoSettlement(ctx.deps, ctx.ana.profileId as string, TRIP_ID, foreign.id);
    expect(await ctx.repo.listSettlements(other)).toHaveLength(1);
  });
});

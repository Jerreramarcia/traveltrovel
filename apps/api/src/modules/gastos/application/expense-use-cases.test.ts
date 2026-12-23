import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense,
  type ExpenseInput,
} from "./expense-use-cases.js";
import type { ExpenseAdded } from "../domain/events.js";

const SPENT = new Date("2026-12-19T20:00:00.000Z");

type Ctx = ReturnType<typeof setupGastos>;

const input = (ctx: Ctx, overrides: Partial<ExpenseInput> = {}): ExpenseInput => ({
  description: "Cena",
  category: "food",
  amount: { amountMinor: 3000, currency: "EUR" },
  spentAt: SPENT,
  paidBy: ctx.ana.id,
  stopId: null,
  split: { mode: "equal", participants: [ctx.ana.id, ctx.luis.id, ctx.marta.id] },
  ...overrides,
});

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

describe("createExpense", () => {
  it("in the trip currency: rate 1, provider, converted = amount, and no rates call", async () => {
    const ctx = setupGastos();
    const e = await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, input(ctx));
    expect(e.rate).toBe("1");
    expect(e.rateSource).toBe("provider");
    expect(e.converted).toEqual({ amountMinor: 3000, currency: "EUR" });
    expect(e.shares.map((s) => s.converted.amountMinor)).toEqual([1000, 1000, 1000]);
    expect(ctx.rates.requested).toEqual([]);
  });

  it("in another currency: asks for the UTC day of spentAt and converts (5.000 JPY = 30,76 EUR)", async () => {
    const ctx = setupGastos();
    const e = await createExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" } }),
    );
    expect(ctx.rates.requested).toEqual(["2026-12-19"]);
    expect(e.rate).toBe("0.006152710269");
    expect(e.rateDate).toBe("2026-12-19");
    expect(e.converted).toEqual({ amountMinor: 3076, currency: "EUR" });
    // Los céntimos sobrantes del reparto van a los primeros: 3076 = 1026 + 1025 + 1025.
    expect(e.shares.map((s) => s.converted.amountMinor)).toEqual([1026, 1025, 1025]);
    expect(e.shares.map((s) => s.amount.amountMinor)).toEqual([1667, 1667, 1666]);
  });

  it("with chargedMinor: manual, no rate, and no rates call", async () => {
    const ctx = setupGastos();
    const e = await createExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, chargedMinor: 3100 }),
    );
    expect(ctx.rates.requested).toEqual([]);
    expect(e).toMatchObject({ rateSource: "manual", rate: null, rateDate: null });
    expect(e.converted.amountMinor).toBe(3100);
  });

  it("RATES_UNAVAILABLE does not stop an expense in the trip currency, but stops a foreign one", async () => {
    const ctx = setupGastos();
    ctx.rates.failWith503();
    const profile = ctx.ana.profileId as string;
    expect(await code(createExpense(ctx.deps, profile, TRIP_ID, input(ctx)))).toBe("ok");
    expect(
      await code(
        createExpense(
          ctx.deps,
          profile,
          TRIP_ID,
          input(ctx, { amount: { amountMinor: 5000, currency: "JPY" } }),
        ),
      ),
    ).toBe("503 RATES_UNAVAILABLE");
    expect(await listExpenses(ctx.deps, profile, TRIP_ID)).toHaveLength(1);
  });

  it("400 INVALID_REQUEST, not a crash, when the converted amount overflows", async () => {
    const ctx = setupGastos({ currency: "IDR", rates: { IDR: "17000.000000000000" } });
    const { deps } = ctx;
    const huge = input(ctx, { amount: { amountMinor: 1_000_000_000_000, currency: "JPY" } });
    const error = await createExpense(deps, ctx.ana.profileId as string, TRIP_ID, huge).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: "INVALID_REQUEST", status: 400 });
    expect(await listExpenses(deps, ctx.ana.profileId as string, TRIP_ID)).toHaveLength(0);
  });

  it("orders the shares by joinedAt whatever the order of the input", async () => {
    const ctx = setupGastos();
    const e = await createExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      input(ctx, {
        amount: { amountMinor: 1000, currency: "EUR" },
        split: { mode: "equal", participants: [ctx.marta.id, ctx.luis.id, ctx.ana.id] },
      }),
    );
    expect(e.shares.map((s) => s.participantId)).toEqual([ctx.ana.id, ctx.luis.id, ctx.marta.id]);
    expect(e.shares.map((s) => s.amount.amountMinor)).toEqual([334, 333, 333]);
  });

  it("publishes ExpenseAdded for the people with an account in the split, minus the creator", async () => {
    const ctx = setupGastos();
    await createExpense(ctx.deps, ctx.ana.profileId as string, TRIP_ID, input(ctx));
    const event = ctx.published.find((e) => e.type === "gastos.ExpenseAdded") as ExpenseAdded;
    expect(event.recipientProfileIds).toEqual([ctx.luis.profileId]);
    expect(event).toMatchObject({
      tripId: TRIP_ID,
      tripName: "Kioto",
      actorProfileId: ctx.ana.profileId,
      converted: { amountMinor: 3000, currency: "EUR" },
    });
  });

  it("422 PARTICIPANT_NOT_ACTIVE for a payer or a participant who left", async () => {
    const ctx = setupGastos();
    ctx.participants.leave(TRIP_ID, ctx.luis.id);
    const profile = ctx.ana.profileId as string;
    expect(await code(createExpense(ctx.deps, profile, TRIP_ID, input(ctx)))).toBe(
      "422 PARTICIPANT_NOT_ACTIVE",
    );
    expect(
      await code(
        createExpense(
          ctx.deps,
          profile,
          TRIP_ID,
          input(ctx, { paidBy: ctx.luis.id, split: { mode: "equal", participants: [ctx.ana.id] } }),
        ),
      ),
    ).toBe("422 PARTICIPANT_NOT_ACTIVE");
  });

  it("422 PARTICIPANT_NOT_ACTIVE for someone who is not in the trip", async () => {
    const ctx = setupGastos();
    const stranger = "50000000-0000-4000-8000-000000000001";
    expect(
      await code(
        createExpense(
          ctx.deps,
          ctx.ana.profileId as string,
          TRIP_ID,
          input(ctx, { paidBy: stranger }),
        ),
      ),
    ).toBe("422 PARTICIPANT_NOT_ACTIVE");
  });

  it("404 for an outsider, 403 for a viewer, and a spender may write", async () => {
    const ctx = setupGastos();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    const spender = ctx.participants.add(TRIP_ID, "Sol", "spender");
    expect(
      await code(
        createExpense(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID, input(ctx)),
      ),
    ).toBe("404 NOT_FOUND");
    expect(
      await code(createExpense(ctx.deps, viewer.profileId as string, TRIP_ID, input(ctx))),
    ).toBe("403 FORBIDDEN");
    expect(
      await code(createExpense(ctx.deps, spender.profileId as string, TRIP_ID, input(ctx))),
    ).toBe("ok");
  });

  it("a person who left cannot write (404)", async () => {
    const ctx = setupGastos();
    ctx.participants.leave(TRIP_ID, ctx.luis.id);
    expect(
      await code(createExpense(ctx.deps, ctx.luis.profileId as string, TRIP_ID, input(ctx))),
    ).toBe("404 NOT_FOUND");
  });
});

describe("updateExpense", () => {
  const seed = async (ctx: Ctx, overrides: Partial<ExpenseInput> = {}) => {
    const created = await createExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, ...overrides }),
    );
    ctx.rates.requested.length = 0;
    return created;
  };

  it("editing only the description keeps the rate and does not ask for rates", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    const after = await updateExpense(
      ctx.deps,
      ctx.luis.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, description: "Cena rica" }),
    );
    expect(ctx.rates.requested).toEqual([]);
    expect(after).toMatchObject({
      description: "Cena rica",
      rate: before.rate,
      rateDate: before.rateDate,
      rateSource: before.rateSource,
      converted: before.converted,
    });
    expect(after.updatedBy?.participantId).toBe(ctx.luis.id);
    expect(after.createdBy.participantId).toBe(ctx.ana.id);
  });

  it("a different time on the same UTC day keeps the rate", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, {
        amount: { amountMinor: 5000, currency: "JPY" },
        spentAt: new Date("2026-12-19T03:00:00.000Z"),
      }),
    );
    expect(ctx.rates.requested).toEqual([]);
  });

  it("editing the amount asks for the rate again", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    const after = await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, { amount: { amountMinor: 10_000, currency: "JPY" } }),
    );
    expect(ctx.rates.requested).toEqual(["2026-12-19"]);
    expect(after.converted.amountMinor).toBe(6153);
    expect(after.shares.reduce((acc, s) => acc + s.converted.amountMinor, 0)).toBe(6153);
  });

  it("editing the day asks for the rate again", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, {
        amount: { amountMinor: 5000, currency: "JPY" },
        spentAt: new Date("2026-12-18T20:00:00.000Z"),
      }),
    );
    expect(ctx.rates.requested).toEqual(["2026-12-18"]);
  });

  it("chargedMinor does not ask for rates and makes the expense manual", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    const after = await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, chargedMinor: 3200 }),
    );
    expect(ctx.rates.requested).toEqual([]);
    expect(after).toMatchObject({ rateSource: "manual", rate: null, rateDate: null });
    expect(after.converted.amountMinor).toBe(3200);
  });

  it("a manual expense whose amount changes without chargedMinor goes back to provider", async () => {
    const ctx = setupGastos();
    const manual = await seed(ctx, { chargedMinor: 3200 });
    expect(manual.rateSource).toBe("manual");
    const after = await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      manual.id,
      input(ctx, { amount: { amountMinor: 6000, currency: "JPY" } }),
    );
    expect(after.rateSource).toBe("provider");
    expect(after.rate).toBe("0.006152710269");
    expect(after.converted.amountMinor).toBe(3692);
  });

  it("a manual expense edited without touching the amount stays manual", async () => {
    const ctx = setupGastos();
    const manual = await seed(ctx, { chargedMinor: 3200 });
    const after = await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      manual.id,
      input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, description: "Otra" }),
    );
    expect(after).toMatchObject({ rateSource: "manual", rate: null });
    expect(after.converted.amountMinor).toBe(3200);
    expect(ctx.rates.requested).toEqual([]);
  });

  it("changing the split recalculates the shares", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    const after = await updateExpense(
      ctx.deps,
      ctx.ana.profileId as string,
      TRIP_ID,
      before.id,
      input(ctx, {
        amount: { amountMinor: 5000, currency: "JPY" },
        split: {
          mode: "exact",
          shares: [
            { participantId: ctx.ana.id, amountMinor: 1000 },
            { participantId: ctx.luis.id, amountMinor: 4000 },
          ],
        },
      }),
    );
    expect(after.splitMode).toBe("exact");
    expect(
      after.shares.map((s) => [s.participantId, s.amount.amountMinor, s.converted.amountMinor]),
    ).toEqual([
      [ctx.ana.id, 1000, 615],
      [ctx.luis.id, 4000, 2461],
    ]);
    expect(ctx.rates.requested).toEqual([]);
  });

  it("a spender edits an expense of someone else; a viewer gets 403", async () => {
    const ctx = setupGastos();
    const before = await seed(ctx);
    const spender = ctx.participants.add(TRIP_ID, "Sol", "spender");
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    const same = input(ctx, { amount: { amountMinor: 5000, currency: "JPY" }, description: "X" });
    expect(
      await code(updateExpense(ctx.deps, spender.profileId as string, TRIP_ID, before.id, same)),
    ).toBe("ok");
    expect(
      await code(updateExpense(ctx.deps, viewer.profileId as string, TRIP_ID, before.id, same)),
    ).toBe("403 FORBIDDEN");
  });

  it("404 for an expense that does not exist or belongs to another trip", async () => {
    const ctx = setupGastos();
    const other = "30000000-0000-4000-8000-000000000002";
    ctx.participants.addTrip(other);
    const someone = ctx.participants.add(other, "Otra", "organizer");
    const foreign = await createExpense(ctx.deps, someone.profileId as string, other, {
      ...input(ctx),
      paidBy: someone.id,
      split: { mode: "equal", participants: [someone.id] },
    });
    const profile = ctx.ana.profileId as string;
    expect(await code(updateExpense(ctx.deps, profile, TRIP_ID, foreign.id, input(ctx)))).toBe(
      "404 NOT_FOUND",
    );
    expect(
      await code(
        updateExpense(
          ctx.deps,
          profile,
          TRIP_ID,
          "60000000-0000-4000-8000-000000000000",
          input(ctx),
        ),
      ),
    ).toBe("404 NOT_FOUND");
  });

  // Foco de revisión, caso 3.
  describe("when someone who is in the expense has already left", () => {
    const withLeaver = async () => {
      const ctx = setupGastos();
      const created = await createExpense(
        ctx.deps,
        ctx.ana.profileId as string,
        TRIP_ID,
        input(ctx, { paidBy: ctx.luis.id }),
      );
      ctx.participants.leave(TRIP_ID, ctx.luis.id);
      return { ctx, created };
    };

    it("saving without touching the split works (payer and share kept)", async () => {
      const { ctx, created } = await withLeaver();
      const after = await updateExpense(
        ctx.deps,
        ctx.ana.profileId as string,
        TRIP_ID,
        created.id,
        input(ctx, { paidBy: ctx.luis.id, description: "Cena de todos" }),
      );
      expect(after.description).toBe("Cena de todos");
      expect(after.paidBy).toMatchObject({ participantId: ctx.luis.id, active: false });
      expect(after.shares.find((s) => s.participantId === ctx.luis.id)?.active).toBe(false);
    });

    it("adding that person to another expense gives 422 PARTICIPANT_NOT_ACTIVE", async () => {
      const { ctx, created } = await withLeaver();
      const profile = ctx.ana.profileId as string;
      const other = await createExpense(
        ctx.deps,
        profile,
        TRIP_ID,
        input(ctx, {
          split: { mode: "equal", participants: [ctx.ana.id, ctx.marta.id] },
        }),
      );
      expect(created.id).not.toBe(other.id);
      // Luis sale en el reparto que se manda (input por defecto) y no estaba en este gasto.
      expect(await code(updateExpense(ctx.deps, profile, TRIP_ID, other.id, input(ctx)))).toBe(
        "422 PARTICIPANT_NOT_ACTIVE",
      );
      const asPayer = input(ctx, {
        paidBy: ctx.luis.id,
        split: { mode: "equal", participants: [ctx.ana.id] },
      });
      expect(await code(updateExpense(ctx.deps, profile, TRIP_ID, other.id, asPayer))).toBe(
        "422 PARTICIPANT_NOT_ACTIVE",
      );
    });

    it("being a share does not allow being the payer (the role must match)", async () => {
      const ctx = setupGastos();
      const profile = ctx.ana.profileId as string;
      const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
      ctx.participants.leave(TRIP_ID, ctx.luis.id);
      expect(await code(updateExpense(ctx.deps, profile, TRIP_ID, created.id, input(ctx)))).toBe(
        "ok",
      );
      expect(
        await code(
          updateExpense(
            ctx.deps,
            profile,
            TRIP_ID,
            created.id,
            input(ctx, { paidBy: ctx.luis.id }),
          ),
        ),
      ).toBe("422 PARTICIPANT_NOT_ACTIVE");
    });
  });
});

describe("deleteExpense, getExpense and listExpenses", () => {
  it("deletes; a viewer reads but cannot delete; an outsider gets 404", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    expect((await getExpense(ctx.deps, viewer.profileId as string, TRIP_ID, created.id)).id).toBe(
      created.id,
    );
    expect(await listExpenses(ctx.deps, viewer.profileId as string, TRIP_ID)).toHaveLength(1);
    expect(
      await code(deleteExpense(ctx.deps, viewer.profileId as string, TRIP_ID, created.id)),
    ).toBe("403 FORBIDDEN");
    expect(
      await code(listExpenses(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID)),
    ).toBe("404 NOT_FOUND");
    await deleteExpense(ctx.deps, ctx.luis.profileId as string, TRIP_ID, created.id);
    expect(await listExpenses(ctx.deps, profile, TRIP_ID)).toEqual([]);
    expect(await code(deleteExpense(ctx.deps, profile, TRIP_ID, created.id))).toBe(
      "410 EXPENSE_DELETED",
    );
  });

  it("shows «Antiguo miembro» and inactive for someone whose account was deleted", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    ctx.participants.anonymize(TRIP_ID, ctx.luis.id);
    const read = await getExpense(ctx.deps, profile, TRIP_ID, created.id);
    expect(read.shares.find((s) => s.participantId === ctx.luis.id)).toMatchObject({
      name: "Antiguo miembro",
      active: false,
    });
  });
});

describe("client ids, versions and possible duplicates", () => {
  const CLIENT_ID = "01900000-0000-7000-8000-000000000001";

  const failure = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    if (!(error instanceof DomainError)) throw new Error("expected a DomainError");
    return error;
  };

  // Foco de revisión, caso 1.
  it("the same create with the same id twice keeps one expense and answers the same", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const first = await createExpense(ctx.deps, profile, TRIP_ID, { ...input(ctx), id: CLIENT_ID });
    ctx.clock.now += 60_000;
    // El reparto llega en otro orden: el contenido normalizado es el mismo.
    const again = await createExpense(ctx.deps, profile, TRIP_ID, {
      ...input(ctx, {
        split: { mode: "equal", participants: [ctx.marta.id, ctx.ana.id, ctx.luis.id] },
      }),
      id: CLIENT_ID,
    });
    expect(first.id).toBe(CLIENT_ID);
    expect(again).toEqual(first);
    expect(await listExpenses(ctx.deps, profile, TRIP_ID)).toHaveLength(1);
    // El aviso de gasto nuevo sale una sola vez.
    expect(ctx.published.filter((e) => e.type === "gastos.ExpenseAdded")).toHaveLength(1);
  });

  it("the same id with another amount, another author or in another trip is 409 ID_CONFLICT with no details", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    await createExpense(ctx.deps, profile, TRIP_ID, { ...input(ctx), id: CLIENT_ID });
    const otherAmount = await failure(
      createExpense(ctx.deps, profile, TRIP_ID, {
        ...input(ctx, { amount: { amountMinor: 3001, currency: "EUR" } }),
        id: CLIENT_ID,
      }),
    );
    expect(otherAmount).toMatchObject({ code: "ID_CONFLICT", status: 409, details: undefined });
    expect(
      await code(
        createExpense(ctx.deps, ctx.luis.profileId as string, TRIP_ID, {
          ...input(ctx),
          id: CLIENT_ID,
        }),
      ),
    ).toBe("409 ID_CONFLICT");
    const other = "30000000-0000-4000-8000-000000000002";
    ctx.participants.addTrip(other);
    const someone = ctx.participants.add(other, "Otra", "organizer");
    expect(
      await code(
        createExpense(ctx.deps, someone.profileId as string, other, {
          ...input(ctx),
          paidBy: someone.id,
          split: { mode: "equal", participants: [someone.id] },
          id: CLIENT_ID,
        }),
      ),
    ).toBe("409 ID_CONFLICT");
    const [stored] = await listExpenses(ctx.deps, profile, TRIP_ID);
    expect(stored?.amount.amountMinor).toBe(3000);
  });

  it("the id of a deleted expense cannot be created again (409 ID_CONFLICT)", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    await createExpense(ctx.deps, profile, TRIP_ID, { ...input(ctx), id: CLIENT_ID });
    await deleteExpense(ctx.deps, profile, TRIP_ID, CLIENT_ID);
    expect(
      await code(createExpense(ctx.deps, profile, TRIP_ID, { ...input(ctx), id: CLIENT_ID })),
    ).toBe("409 ID_CONFLICT");
  });

  it("starts at version 1; PUT with an old baseVersion is 409 with the current one; without it, last wins", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    expect(created.version).toBe(1);
    const v2 = await updateExpense(
      ctx.deps,
      ctx.luis.profileId as string,
      TRIP_ID,
      created.id,
      input(ctx, { description: "Cena 2" }),
      1,
    );
    expect(v2.version).toBe(2);
    const stale = await failure(
      updateExpense(ctx.deps, profile, TRIP_ID, created.id, input(ctx, { description: "Mía" }), 1),
    );
    expect(stale).toMatchObject({ code: "EXPENSE_CHANGED", status: 409 });
    expect(stale.details).toEqual({ current: v2 });
    expect((await getExpense(ctx.deps, profile, TRIP_ID, created.id)).description).toBe("Cena 2");
    const v3 = await updateExpense(
      ctx.deps,
      profile,
      TRIP_ID,
      created.id,
      input(ctx, { description: "Sin versión" }),
    );
    expect(v3).toMatchObject({ version: 3, description: "Sin versión" });
  });

  it("DELETE with an old baseVersion is 409 and deletes nothing; with the current one it deletes", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    await updateExpense(ctx.deps, profile, TRIP_ID, created.id, input(ctx, { description: "B" }));
    expect(await code(deleteExpense(ctx.deps, profile, TRIP_ID, created.id, 1))).toBe(
      "409 EXPENSE_CHANGED",
    );
    expect(await listExpenses(ctx.deps, profile, TRIP_ID)).toHaveLength(1);
    expect(await code(deleteExpense(ctx.deps, profile, TRIP_ID, created.id, 2))).toBe("ok");
    expect(await listExpenses(ctx.deps, profile, TRIP_ID)).toEqual([]);
  });

  it("PUT or DELETE on a deleted expense is 410 with who deleted it; an id that never existed, 404", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    await deleteExpense(ctx.deps, ctx.luis.profileId as string, TRIP_ID, created.id);
    const put = await failure(updateExpense(ctx.deps, profile, TRIP_ID, created.id, input(ctx), 1));
    expect(put).toMatchObject({ code: "EXPENSE_DELETED", status: 410 });
    expect(put.details).toEqual({ deletedBy: { name: "Luis" } });
    const del = await failure(deleteExpense(ctx.deps, profile, TRIP_ID, created.id));
    expect(del).toMatchObject({ code: "EXPENSE_DELETED", status: 410 });
    expect(del.details).toEqual({ deletedBy: { name: "Luis" } });
    const never = "60000000-0000-4000-8000-000000000000";
    expect(await code(updateExpense(ctx.deps, profile, TRIP_ID, never, input(ctx)))).toBe(
      "404 NOT_FOUND",
    );
    expect(await code(deleteExpense(ctx.deps, profile, TRIP_ID, never))).toBe("404 NOT_FOUND");
  });

  it("410 names a deleter whose account is gone «Antiguo miembro»; another trip sees a 404", async () => {
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    const created = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    await deleteExpense(ctx.deps, ctx.luis.profileId as string, TRIP_ID, created.id);
    ctx.participants.anonymize(TRIP_ID, ctx.luis.id);
    const gone = await failure(deleteExpense(ctx.deps, profile, TRIP_ID, created.id));
    expect(gone.details).toEqual({ deletedBy: { name: "Antiguo miembro" } });
    const other = "30000000-0000-4000-8000-000000000002";
    ctx.participants.addTrip(other);
    const someone = ctx.participants.add(other, "Otra", "organizer");
    expect(
      await code(deleteExpense(ctx.deps, someone.profileId as string, other, created.id)),
    ).toBe("404 NOT_FOUND");
  });

  it("possibleDuplicateOf: same payer and amount on the same local day of the trip, not another day", async () => {
    // Kioto (Asia/Tokyo, UTC+9).
    const ctx = setupGastos();
    const profile = ctx.ana.profileId as string;
    // 19 a las 20:00 UTC = 20 a las 05:00 en Kioto.
    const first = await createExpense(ctx.deps, profile, TRIP_ID, input(ctx));
    expect(first.possibleDuplicateOf).toEqual([]);
    // 20 a las 10:00 UTC = 20 a las 19:00 en Kioto: otro día en UTC, el mismo en el viaje.
    const sameDay = await createExpense(
      ctx.deps,
      ctx.luis.profileId as string,
      TRIP_ID,
      input(ctx, { spentAt: new Date("2026-12-20T10:00:00.000Z"), description: "Otra cena" }),
    );
    expect(sameDay.possibleDuplicateOf).toEqual([first.id]);
    // 20 a las 16:00 UTC = 21 a la 01:00 en Kioto.
    const nextDay = await createExpense(
      ctx.deps,
      profile,
      TRIP_ID,
      input(ctx, { spentAt: new Date("2026-12-20T16:00:00.000Z") }),
    );
    expect(nextDay.possibleDuplicateOf).toEqual([]);
    const otherPayer = await createExpense(
      ctx.deps,
      profile,
      TRIP_ID,
      input(ctx, { paidBy: ctx.luis.id }),
    );
    expect(otherPayer.possibleDuplicateOf).toEqual([]);
    const otherCurrency = await createExpense(
      ctx.deps,
      profile,
      TRIP_ID,
      input(ctx, { amount: { amountMinor: 3000, currency: "JPY" } }),
    );
    expect(otherCurrency.possibleDuplicateOf).toEqual([]);
  });
});

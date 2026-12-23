import { afterEach, describe, expect, it } from "vitest";
import type { Expense, ExpenseTombstone, Settlement } from "../domain/expense.js";
import type { ExpenseRepository } from "./expense-repository.js";

type Subject = {
  repo: ExpenseRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");
const HOUR = 60 * 60 * 1000;

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8000-";
/** Días de `exchange_rates` de la batería: tan antiguos que ningún dato real los usa. */
export const TEST_RATES_DAYS = ["1999-01-04", "1999-01-05"];

let counter = 0;
/** Ids únicos por llamada: la base real se comparte entre tests. */
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newExpense(overrides: Partial<Expense> = {}): Expense {
  const [a, b, c] = [nextId(), nextId(), nextId()];
  return {
    id: nextId(),
    tripId: nextId(),
    description: "Cena",
    category: "food",
    amount: { amountMinor: 9000, currency: "JPY" },
    converted: { amountMinor: 55, currency: "EUR" },
    rate: "0.006152741000",
    rateDate: "2026-12-19",
    rateSource: "provider",
    spentAt: NOW,
    paidBy: a,
    stopId: null,
    splitMode: "equal",
    version: 1,
    shares: [
      { participantId: a, position: 0, amountMinor: 3000, convertedMinor: 19 },
      { participantId: b, position: 1, amountMinor: 3000, convertedMinor: 18 },
      { participantId: c, position: 2, amountMinor: 3000, convertedMinor: 18 },
    ],
    createdBy: a,
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function newSettlement(overrides: Partial<Settlement> = {}): Settlement {
  return {
    id: nextId(),
    tripId: nextId(),
    from: nextId(),
    to: nextId(),
    amount: { amountMinor: 1090, currency: "EUR" },
    method: "cash",
    recordedAt: new Date(NOW.getTime() - HOUR),
    createdBy: nextId(),
    createdAt: NOW,
    ...overrides,
  };
}

function tombstoneOf(e: Expense, deletedByProfileId: string | null = nextId()): ExpenseTombstone {
  return {
    id: e.id,
    tripId: e.tripId,
    deletedByProfileId,
    deletedAt: new Date(NOW.getTime() + HOUR),
  };
}

/** Valor presente o fallo del test: sustituye a `!`, que el lint prohíbe. */
function def<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("valor ausente en el test");
  return value;
}

/** Batería que debe pasar todo adaptador de ExpenseRepository. */
export function describeExpenseRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`ExpenseRepository (${name})`, () => {
    let subject: Subject;

    const setup = async () => {
      subject = await makeSubject();
      return subject.repo;
    };

    afterEach(async () => {
      await subject.cleanup();
    });

    it("inserta y lee un gasto con 3 partes conservando position y convertedMinor", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      expect(await repo.findExpense(e.id)).toEqual(e);
    });

    it("conserva un gasto sin tipo (misma divisa), con parada y con actualizador", async () => {
      const repo = await setup();
      const e = newExpense({
        amount: { amountMinor: 1000, currency: "EUR" },
        converted: { amountMinor: 1000, currency: "EUR" },
        rate: null,
        rateDate: null,
        rateSource: "manual",
        stopId: nextId(),
        splitMode: "exact",
      });
      e.updatedBy = e.createdBy;
      e.shares = [
        { participantId: e.paidBy, position: 0, amountMinor: 1000, convertedMinor: 1000 },
      ];
      await repo.insertExpense(e);
      expect(await repo.findExpense(e.id)).toEqual(e);
    });

    it("devuelve null si el gasto no existe", async () => {
      const repo = await setup();
      expect(await repo.findExpense(nextId())).toBeNull();
    });

    it("actualizar cambia los datos y reemplaza las partes", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      const [first, second] = e.shares;
      const changed: Expense = {
        ...e,
        description: "Cena y copas",
        updatedBy: def(second).participantId,
        updatedAt: new Date(NOW.getTime() + HOUR),
        shares: [
          {
            participantId: def(first).participantId,
            position: 0,
            amountMinor: 4500,
            convertedMinor: 28,
          },
          {
            participantId: def(second).participantId,
            position: 1,
            amountMinor: 4500,
            convertedMinor: 27,
          },
        ],
      };
      await repo.updateExpense(changed);
      expect(await repo.findExpense(e.id)).toEqual(changed);
    });

    it("borrar el gasto borra sus partes", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      await repo.deleteExpense(tombstoneOf(e));
      expect(await repo.findExpense(e.id)).toBeNull();
      expect(await repo.listExpenses(e.tripId)).toEqual([]);
      // Si quedaran partes huérfanas, reinsertar el mismo id chocaría con la clave de las partes.
      await repo.insertExpense(e);
      expect(await repo.findExpense(e.id)).toEqual(e);
    });

    it("insertExpense devuelve true y, con un id que ya existe, false sin tocar el guardado", async () => {
      const repo = await setup();
      const e = newExpense();
      expect(await repo.insertExpense(e)).toBe(true);
      expect(await repo.insertExpense({ ...e, description: "Otra", shares: [] })).toBe(false);
      expect(await repo.findExpense(e.id)).toEqual(e);
    });

    it("guarda la versión que trae el gasto al actualizar", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      await repo.updateExpense({ ...e, version: 2, description: "Cena 2" });
      expect(await repo.findExpense(e.id)).toMatchObject({ version: 2, description: "Cena 2" });
    });

    it("borrar deja una lápida con quién y cuándo; sin lápida, null", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      const tombstone = tombstoneOf(e);
      await repo.deleteExpense(tombstone);
      expect(await repo.findTombstone(e.id)).toEqual(tombstone);
      expect(await repo.findTombstone(nextId())).toBeNull();
    });

    it("forgetDeleter quita la cuenta borrada de sus lápidas y no de las de otros", async () => {
      const repo = await setup();
      const [gone, kept] = [nextId(), nextId()];
      const mine = newExpense();
      const theirs = newExpense();
      for (const x of [mine, theirs]) await repo.insertExpense(x);
      await repo.deleteExpense(tombstoneOf(mine, gone));
      await repo.deleteExpense(tombstoneOf(theirs, kept));
      await repo.forgetDeleter(gone);
      expect((await repo.findTombstone(mine.id))?.deletedByProfileId).toBeNull();
      expect((await repo.findTombstone(theirs.id))?.deletedByProfileId).toBe(kept);
    });

    it("findExpense con bloqueo dentro de una transacción lee el gasto", async () => {
      const repo = await setup();
      const e = newExpense();
      await repo.insertExpense(e);
      expect(await repo.withTransaction((tx) => tx.findExpense(e.id, { lock: true }))).toEqual(e);
      expect(
        await repo.withTransaction((tx) => tx.findExpense(nextId(), { lock: true })),
      ).toBeNull();
    });

    it("lista los gastos del viaje del más reciente al más antiguo", async () => {
      const repo = await setup();
      const tripId = nextId();
      const old = newExpense({ tripId, spentAt: new Date("2026-12-18T10:00:00.000Z") });
      const recent = newExpense({ tripId, spentAt: new Date("2026-12-20T10:00:00.000Z") });
      const middle = newExpense({ tripId, spentAt: new Date("2026-12-19T10:00:00.000Z") });
      const other = newExpense();
      for (const e of [old, recent, middle, other]) await repo.insertExpense(e);
      const listed = await repo.listExpenses(tripId);
      expect(listed.map((e) => e.id)).toEqual([recent.id, middle.id, old.id]);
      expect(def(listed[0]).shares).toHaveLength(3);
    });

    it("inserta, lee, lista y borra pagos", async () => {
      const repo = await setup();
      const tripId = nextId();
      const first = newSettlement({ tripId });
      const second = newSettlement({
        tripId,
        method: "transfer",
        createdAt: new Date(NOW.getTime() + HOUR),
      });
      expect(await repo.insertSettlement(second)).toBe(true);
      await repo.insertSettlement(first);
      expect(
        await repo.insertSettlement({ ...first, amount: { amountMinor: 1, currency: "EUR" } }),
      ).toBe(false);
      expect(await repo.findSettlement(first.id)).toEqual(first);
      expect((await repo.listSettlements(tripId)).map((s) => s.id)).toEqual([first.id, second.id]);
      await repo.deleteSettlement(first.id);
      expect(await repo.findSettlement(first.id)).toBeNull();
      expect((await repo.listSettlements(tripId)).map((s) => s.id)).toEqual([second.id]);
    });

    it("hasActivity es false sin nada, true con un gasto y true con solo un pago", async () => {
      const repo = await setup();
      const empty = nextId();
      expect(await repo.hasActivity(empty)).toBe(false);

      const withExpense = newExpense();
      await repo.insertExpense(withExpense);
      expect(await repo.hasActivity(withExpense.tripId)).toBe(true);

      const withSettlement = newSettlement();
      await repo.insertSettlement(withSettlement);
      expect(await repo.hasActivity(withSettlement.tripId)).toBe(true);
    });

    it("deleteTripData deja el viaje sin filas y no toca otros viajes", async () => {
      const repo = await setup();
      const e = newExpense();
      const s = newSettlement({ tripId: e.tripId });
      const keep = newExpense();
      const gone = newExpense({ tripId: e.tripId });
      const keptGone = newExpense();
      await repo.insertExpense(e);
      await repo.insertSettlement(s);
      await repo.insertExpense(keep);
      for (const x of [gone, keptGone]) {
        await repo.insertExpense(x);
        await repo.deleteExpense(tombstoneOf(x));
      }
      await repo.touchReminder(e.tripId, nextId(), nextId(), NOW, 24 * HOUR);

      await repo.deleteTripData(e.tripId);

      expect(await repo.listExpenses(e.tripId)).toEqual([]);
      expect(await repo.listSettlements(e.tripId)).toEqual([]);
      expect(await repo.hasActivity(e.tripId)).toBe(false);
      expect(await repo.findExpense(keep.id)).toEqual(keep);
      expect(await repo.findTombstone(gone.id)).toBeNull();
      expect(await repo.findTombstone(keptGone.id)).not.toBeNull();
    });

    it("deleteReceiptReads borra los contadores de ese perfil y no los de otros", async () => {
      const repo = await setup();
      const [gone, kept] = [nextId(), nextId()];
      expect(await repo.incrementReceiptReads(gone, "2026-12-20", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(gone, "2026-12-21", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(kept, "2026-12-20", 1)).toBe(true);

      await repo.deleteReceiptReads(gone);

      expect(await repo.incrementReceiptReads(gone, "2026-12-20", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(gone, "2026-12-21", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(kept, "2026-12-20", 1)).toBe(false);
    });

    it("touchReminder: true y luego false dentro de 24 h, y true a las 24 h y 1 ms", async () => {
      const repo = await setup();
      const [trip, debtor, creditor] = [nextId(), nextId(), nextId()];
      const gap = 24 * HOUR;
      expect(await repo.touchReminder(trip, debtor, creditor, NOW, gap)).toBe(true);
      expect(
        await repo.touchReminder(trip, debtor, creditor, new Date(NOW.getTime() + HOUR), gap),
      ).toBe(false);
      expect(
        await repo.touchReminder(trip, debtor, creditor, new Date(NOW.getTime() + gap - 1), gap),
      ).toBe(false);
      expect(
        await repo.touchReminder(trip, debtor, creditor, new Date(NOW.getTime() + gap + 1), gap),
      ).toBe(true);
    });

    it("touchReminder: la deuda inversa y otro viaje son recordatorios distintos", async () => {
      const repo = await setup();
      const [trip, debtor, creditor] = [nextId(), nextId(), nextId()];
      const gap = 24 * HOUR;
      expect(await repo.touchReminder(trip, debtor, creditor, NOW, gap)).toBe(true);
      expect(await repo.touchReminder(trip, creditor, debtor, NOW, gap)).toBe(true);
      expect(await repo.touchReminder(nextId(), debtor, creditor, NOW, gap)).toBe(true);
    });

    it("incrementReceiptReads con límite 2 devuelve true, true y false", async () => {
      const repo = await setup();
      const profile = nextId();
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 2)).toBe(true);
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 2)).toBe(true);
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 2)).toBe(false);
      // Otro día y otro perfil tienen su propio contador.
      expect(await repo.incrementReceiptReads(profile, "2026-12-21", 2)).toBe(true);
      expect(await repo.incrementReceiptReads(nextId(), "2026-12-20", 2)).toBe(true);
    });

    it("releaseReceiptRead devuelve una lectura y nunca baja de 0", async () => {
      const repo = await setup();
      const profile = nextId();
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 1)).toBe(false);
      await repo.releaseReceiptRead(profile, "2026-12-20");
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 1)).toBe(true);
      // Sin contador, o ya a 0, no hace nada.
      await repo.releaseReceiptRead(profile, "2026-12-20");
      await repo.releaseReceiptRead(profile, "2026-12-20");
      await repo.releaseReceiptRead(nextId(), "2026-12-20");
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 1)).toBe(true);
      expect(await repo.incrementReceiptReads(profile, "2026-12-20", 1)).toBe(false);
    });

    it("incrementReceiptReads con límite 0 no deja pasar ninguna", async () => {
      const repo = await setup();
      expect(await repo.incrementReceiptReads(nextId(), "2026-12-20", 0)).toBe(false);
    });

    it("getRates devuelve null sin datos, y putRates guarda y reemplaza", async () => {
      const repo = await setup();
      const [day] = TEST_RATES_DAYS;
      expect(await repo.getRates(def(day))).toBeNull();
      await repo.putRates(
        def(day),
        { USD: "1.050000000000", JPY: "162.530000000000" },
        "1999-01-01",
      );
      expect(await repo.getRates(def(day))).toEqual({
        rates: { USD: "1.050000000000", JPY: "162.530000000000" },
        publishedDate: "1999-01-01",
      });
      await repo.putRates(def(day), { USD: "1.060000000000" }, "1999-01-04");
      expect(await repo.getRates(def(day))).toEqual({
        rates: { USD: "1.060000000000" },
        publishedDate: "1999-01-04",
      });
    });

    it("listForParticipant devuelve lo que pagó, lo que debe y sus pagos", async () => {
      const repo = await setup();
      const e = newExpense();
      const [payer, middle] = e.shares.map((s) => s.participantId);
      const stranger = nextId();
      const unrelated = newExpense();
      const asPayer = newSettlement({ tripId: e.tripId, from: def(payer), to: stranger });
      const asReceiver = newSettlement({ tripId: e.tripId, from: stranger, to: def(middle) });
      const noise = newSettlement();
      for (const x of [e, unrelated]) await repo.insertExpense(x);
      for (const s of [asPayer, asReceiver, noise]) await repo.insertSettlement(s);

      const mine = await repo.listForParticipant([def(middle)]);
      expect(mine.expenses.map((x) => x.id)).toEqual([e.id]);
      expect(mine.settlements.map((s) => s.id)).toEqual([asReceiver.id]);

      const both = await repo.listForParticipant([def(payer), def(middle)]);
      expect(both.settlements.map((s) => s.id).sort()).toEqual([asPayer.id, asReceiver.id].sort());
      expect(await repo.listForParticipant([])).toEqual({ expenses: [], settlements: [] });
    });

    it("withTransaction confirma si la función termina y deshace si lanza", async () => {
      const repo = await setup();
      const kept = newExpense();
      await repo.withTransaction((tx) => tx.insertExpense(kept));
      expect(await repo.findExpense(kept.id)).toEqual(kept);

      const lost = newExpense();
      await expect(
        repo.withTransaction(async (tx) => {
          await tx.insertExpense(lost);
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(await repo.findExpense(lost.id)).toBeNull();
    });
  });
}

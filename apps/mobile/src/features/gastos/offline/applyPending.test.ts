import { ANA_ID, balancesFixture, eur, LUIS_ID, ME_ID, summaryFixture, TRIP_ID } from "../testing";
import { applyPending, type ApplyContext } from "./applyPending";
import { localBalances, localSummary } from "./localSummary";
import type { OutboxEntry } from "./outbox";

// Gastos y pagos sin enviar aplicados a lo guardado en el móvil: los saldos provisionales salen
// del mismo cálculo que la API (`@app/shared`).

const NEW_ID = "0190a000-0000-7000-8000-0000000000c9";
const SETTLEMENT_ID = "0190a000-0000-7000-8000-0000000000d9";

const ctx: ApplyContext = {
  tripCurrency: "EUR",
  rates: { JPY: "0.005785697755" },
  people: [
    { participantId: ME_ID, name: "Juanma", active: true },
    { participantId: ANA_ID, name: "Ana", active: true },
    { participantId: LUIS_ID, name: "Luis", active: true },
  ],
  me: { participantId: ME_ID, name: "Juanma" },
};

let seq = 0;
function entry(overrides: Partial<OutboxEntry> & Pick<OutboxEntry, "kind" | "targetId">) {
  seq += 1;
  return {
    seq,
    tripId: TRIP_ID,
    queuedAt: "2030-10-14T21:00:00.000Z",
    status: "pending" as const,
    ...overrides,
  };
}

const ramen = (extra: object = {}) => ({
  description: "Ramen",
  category: "food" as const,
  amount: { amountMinor: 22222, currency: "JPY" as const },
  spentAt: "2030-10-14T20:00:00.000Z",
  paidBy: ME_ID,
  stopId: null,
  split: { mode: "equal" as const, participants: [ME_ID, ANA_ID] },
  ...extra,
});

describe("applyPending", () => {
  it("un gasto de 22.222 JPY sin red usa el tipo guardado y reparte 6429 y 6428 céntimos", () => {
    const { expenses } = applyPending(
      [],
      [],
      [entry({ kind: "createExpense", targetId: NEW_ID, payload: ramen() })],
      ctx,
    );
    const [created] = expenses;
    expect(created).toMatchObject({
      id: NEW_ID,
      provisional: true,
      converted: eur(12857),
      rate: "0.005785697755",
      rateSource: "provider",
      paidBy: { participantId: ME_ID, name: "Juanma" },
      createdBy: { participantId: ME_ID, name: "Juanma" },
    });
    expect(created?.shares.map((share) => share.converted.amountMinor)).toEqual([6429, 6428]);
    expect(created?.shares.map((share) => share.amount.amountMinor)).toEqual([11111, 11111]);

    const balances = localBalances(expenses, [], balancesFixture(), ME_ID);
    const sum = balances.people.reduce((acc, person) => acc + person.balance.amountMinor, 0);
    expect(sum).toBe(0);
    expect(balances.people.find((p) => p.participantId === ME_ID)?.balance).toEqual(eur(6428));
    expect(balances.transfers).toEqual([{ from: ANA_ID, to: ME_ID, amount: eur(6428) }]);
  });

  it("con el importe cobrado (chargedMinor) usa ese importe, con tipo manual", () => {
    const { expenses } = applyPending(
      [],
      [],
      [entry({ kind: "createExpense", targetId: NEW_ID, payload: ramen({ chargedMinor: 12000 }) })],
      ctx,
    );
    expect(expenses[0]).toMatchObject({ converted: eur(12000), rateSource: "manual", rate: null });
    expect(expenses[0]?.shares.map((share) => share.converted.amountMinor)).toEqual([6000, 6000]);
  });

  it("edita, borra y ordena sobre la lista guardada; lo enviado o por revisar no se aplica", () => {
    const [tea, breakfast] = summaryFixture().recent;
    if (tea === undefined || breakfast === undefined) throw new Error("sin gastos");
    const { expenses } = applyPending(
      [tea, breakfast],
      [],
      [
        entry({
          kind: "updateExpense",
          targetId: tea.id,
          baseVersion: 1,
          payload: {
            description: "Ceremonia del té (2)",
            category: "activities",
            amount: eur(4000),
            spentAt: tea.spentAt,
            paidBy: ANA_ID,
            stopId: null,
            split: { mode: "equal", participants: [ME_ID, ANA_ID] },
          },
        }),
        entry({ kind: "deleteExpense", targetId: breakfast.id, baseVersion: 1 }),
        entry({
          kind: "createExpense",
          targetId: NEW_ID,
          payload: ramen(),
          status: "review",
          review: { reason: "rejected", status: 403, code: "FORBIDDEN" },
        }),
      ],
      ctx,
    );
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({
      id: tea.id,
      description: "Ceremonia del té (2)",
      version: 1,
      provisional: true,
      converted: eur(4000),
      paidBy: { participantId: ANA_ID, name: "Ana" },
      updatedBy: { participantId: ME_ID, name: "Juanma" },
      createdBy: tea.createdBy,
    });
  });

  it("un pago sin enviar entra en los saldos; deshacer uno guardado lo quita", () => {
    const saved = {
      id: "0190a000-0000-7000-8000-0000000000d1",
      from: LUIS_ID,
      to: ME_ID,
      amount: eur(1000),
      method: "cash" as const,
      recordedAt: "2030-10-14T10:00:00.000Z",
      createdBy: { participantId: ME_ID, name: "Juanma" },
      createdAt: "2030-10-14T10:00:00.000Z",
    };
    const { settlements } = applyPending(
      [],
      [saved],
      [
        entry({
          kind: "recordSettlement",
          targetId: SETTLEMENT_ID,
          payload: {
            from: ANA_ID,
            to: ME_ID,
            amountMinor: 913,
            method: "transfer",
            recordedAt: "2030-10-14T21:00:00.000Z",
          },
        }),
        entry({ kind: "undoSettlement", targetId: saved.id }),
      ],
      ctx,
    );
    expect(settlements).toEqual([
      expect.objectContaining({
        id: SETTLEMENT_ID,
        from: ANA_ID,
        amount: eur(913),
        method: "transfer",
        provisional: true,
      }),
    ]);
  });
});

describe("localSummary", () => {
  it("recalcula total, hoy, categorías, tu saldo y los últimos cinco", () => {
    const now = new Date();
    const spentAt = now.toISOString();
    const { expenses } = applyPending(
      summaryFixture().recent,
      [],
      [entry({ kind: "createExpense", targetId: NEW_ID, payload: ramen({ spentAt }) })],
      ctx,
    );
    const balances = localBalances(expenses, [], balancesFixture(), ME_ID);
    const summary = localSummary(expenses, balances, { meId: ME_ID, now });
    expect(summary.total).toEqual(eur(3500 + 1090 + 12857));
    expect(summary.today).toEqual(eur(12857));
    expect(summary.byCategory).toEqual([
      { category: "food", total: eur(1090 + 12857) },
      { category: "activities", total: eur(3500) },
    ]);
    // Del más reciente al más antiguo (los del boceto son de 2030); a igual fecha, como venían.
    expect(summary.recent.map((expense) => expense.id)).toEqual([
      ...summaryFixture().recent.map((expense) => expense.id),
      NEW_ID,
    ]);
    expect(summary.myBalance).toEqual(
      balances.people.find((person) => person.participantId === ME_ID)?.balance,
    );
  });
});

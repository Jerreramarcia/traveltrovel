import { buildShares, convert, type Currency } from "@app/shared";
import type { Expense, ExpenseInput, Settlement, SettlementInput, TripRates } from "../api";
import type { OutboxEntry } from "./outbox";

// Los cambios sin enviar aplicados a lo guardado en el móvil: los gastos y pagos que la persona ve
// mientras la cola espera. El reparto y la conversión son los de la API (`@app/shared`); con los
// tipos de cambio guardados, el importe puede cambiar unos céntimos al sincronizar.

/** Gasto o pago con cambios sin enviar: lo calculó el móvil. */
export type LocalExpense = Expense & { provisional?: true };
export type LocalSettlement = Settlement & { provisional?: true };

export type ApplyContext = {
  tripCurrency: Currency;
  /** Últimos tipos guardados: moneda del viaje por unidad mayor de cada divisa. */
  rates: TripRates["rates"] | undefined;
  /** Personas del viaje, en el orden del reparto de la API (`balances.people`). */
  people: { participantId: string; name: string; active: boolean }[];
  /** Quién hace los cambios (autor de lo creado y editado sin red). */
  me: { participantId: string; name: string } | undefined;
};

/** Lo que cuenta: lo pendiente y lo que se está enviando (lo que espera revisión, no). */
const counts = (entry: OutboxEntry) => entry.status !== "review";

const utcDay = (iso: string) => iso.slice(0, 10);

type Pricing = Pick<Expense, "rate" | "rateDate" | "rateSource"> & { convertedMinor: number };

/** Último tipo conocido de una divisa en los gastos guardados (si no hay tipos guardados). */
function knownRate(expenses: Expense[], currency: Currency): string | null {
  return (
    expenses.find(
      (expense) =>
        expense.amount.currency === currency &&
        expense.rateSource === "provider" &&
        expense.rate !== null,
    )?.rate ?? null
  );
}

/** Igual que la API (`priceOf`), con los tipos guardados en vez del proveedor. */
function priceOf(
  input: ExpenseInput,
  existing: Expense | undefined,
  expenses: Expense[],
  ctx: ApplyContext,
): Pricing {
  const { amount } = input;
  if (
    existing !== undefined &&
    input.chargedMinor === undefined &&
    existing.amount.amountMinor === amount.amountMinor &&
    existing.amount.currency === amount.currency &&
    utcDay(existing.spentAt) === utcDay(input.spentAt)
  ) {
    return {
      convertedMinor: existing.converted.amountMinor,
      rate: existing.rate,
      rateDate: existing.rateDate,
      rateSource: existing.rateSource,
    };
  }
  if (amount.currency === ctx.tripCurrency) {
    return {
      convertedMinor: amount.amountMinor,
      rate: null,
      rateDate: null,
      rateSource: "provider",
    };
  }
  if (input.chargedMinor !== undefined) {
    return { convertedMinor: input.chargedMinor, rate: null, rateDate: null, rateSource: "manual" };
  }
  const rate = ctx.rates?.[amount.currency] ?? knownRate(expenses, amount.currency);
  return {
    convertedMinor:
      rate === null ? 0 : convert(amount.amountMinor, amount.currency, ctx.tripCurrency, rate),
    rate,
    rateDate: null,
    rateSource: "provider",
  };
}

/** El gasto de un crear o editar sin enviar, o null si no se puede calcular. */
function localExpense(
  id: string,
  tripId: string,
  input: ExpenseInput,
  existing: Expense | undefined,
  expenses: Expense[],
  ctx: ApplyContext,
  at: string,
): LocalExpense | null {
  const known = new Map<string, { name: string; active: boolean }>();
  for (const person of ctx.people) known.set(person.participantId, person);
  for (const share of existing?.shares ?? []) {
    if (!known.has(share.participantId)) known.set(share.participantId, share);
  }
  const person = (participantId: string) => ({
    participantId,
    name: known.get(participantId)?.name ?? "",
    active: known.get(participantId)?.active ?? true,
  });
  const requested =
    input.split.mode === "equal"
      ? input.split.participants
      : input.split.shares.map((share) => share.participantId);
  const order = [
    ...ctx.people.map((p) => p.participantId),
    ...requested.filter((id) => !ctx.people.some((p) => p.participantId === id)),
  ];
  try {
    const pricing = priceOf(input, existing, expenses, ctx);
    const shares = buildShares({
      totalMinor: input.amount.amountMinor,
      convertedMinor: pricing.convertedMinor,
      split: input.split,
      order,
    });
    const me = ctx.me ?? { participantId: "", name: "" };
    const converted = (amountMinor: number) => ({ amountMinor, currency: ctx.tripCurrency });
    return {
      id,
      tripId,
      // La versión no sube hasta que el servidor acepte el cambio: es la base de la siguiente edición.
      version: existing?.version ?? 1,
      description: input.description,
      category: input.category,
      amount: { ...input.amount },
      converted: converted(pricing.convertedMinor),
      rate: pricing.rate,
      rateDate: pricing.rateDate,
      rateSource: pricing.rateSource,
      spentAt: input.spentAt,
      paidBy: person(input.paidBy),
      stopId: input.stopId,
      splitMode: input.split.mode,
      shares: shares.map((share) => ({
        ...person(share.participantId),
        amount: { amountMinor: share.amountMinor, currency: input.amount.currency },
        converted: converted(share.convertedMinor),
      })),
      createdBy: existing?.createdBy ?? me,
      updatedBy: existing === undefined ? null : me,
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
      provisional: true,
    };
  } catch {
    // Un reparto que ya no encaja (lo validó el formulario): se queda como estaba.
    return null;
  }
}

/** Del más reciente; a igual fecha, en el orden en que venían. */
const byRecent = (a: Expense, b: Expense) => Date.parse(b.spentAt) - Date.parse(a.spentAt);

/**
 * Aplica la cola (`entries`, solo las que no esperan revisión) a los gastos y pagos guardados del
 * viaje: crear y editar recalculan el gasto (marcado `provisional`), borrar y deshacer lo quitan.
 */
export function applyPending(
  expenses: Expense[],
  settlements: Settlement[],
  entries: OutboxEntry[],
  ctx: ApplyContext,
): { expenses: LocalExpense[]; settlements: LocalSettlement[] } {
  let localExpenses: LocalExpense[] = [...expenses];
  let localSettlements: LocalSettlement[] = [...settlements];
  const pending = entries.filter(counts).sort((a, b) => a.seq - b.seq);
  for (const entry of pending) {
    const { targetId } = entry;
    if (entry.kind === "createExpense" || entry.kind === "updateExpense") {
      const existing = localExpenses.find((expense) => expense.id === targetId);
      // Editar algo que ya no está en lo guardado (otra persona lo borró): no hay qué enseñar.
      if (entry.kind === "updateExpense" && existing === undefined) continue;
      const next = localExpense(
        targetId,
        entry.tripId,
        entry.payload as ExpenseInput,
        existing,
        expenses,
        ctx,
        entry.queuedAt,
      );
      if (next === null) continue;
      localExpenses =
        existing === undefined
          ? [...localExpenses, next]
          : localExpenses.map((expense) => (expense.id === targetId ? next : expense));
    } else if (entry.kind === "deleteExpense") {
      localExpenses = localExpenses.filter((expense) => expense.id !== targetId);
    } else if (entry.kind === "recordSettlement") {
      if (localSettlements.some((settlement) => settlement.id === targetId)) continue;
      const input = entry.payload as SettlementInput;
      localSettlements = [
        ...localSettlements,
        {
          id: targetId,
          from: input.from,
          to: input.to,
          amount: { amountMinor: input.amountMinor, currency: ctx.tripCurrency },
          method: input.method,
          recordedAt: input.recordedAt ?? entry.queuedAt,
          createdBy: ctx.me ?? { participantId: "", name: "" },
          createdAt: entry.queuedAt,
          provisional: true,
        },
      ];
    } else {
      localSettlements = localSettlements.filter((settlement) => settlement.id !== targetId);
    }
  }
  return { expenses: [...localExpenses].sort(byRecent), settlements: localSettlements };
}

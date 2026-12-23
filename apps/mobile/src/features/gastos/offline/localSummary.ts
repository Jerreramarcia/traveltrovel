import { computeBalances, suggestTransfers } from "@app/shared";
import type { Balances, ExpenseCategory, ExpensesSummary } from "../api";
import { formatLocalDate } from "../expenseDraft";
import type { LocalExpense, LocalSettlement } from "./applyPending";

// Resumen y saldos recalculados en el móvil con los cambios sin enviar (`applyPending`): las mismas
// cuentas que la API (`computeBalances` y `suggestTransfers` de `@app/shared`).

/** El orden de las categorías en el resumen, como la API. */
const CATEGORIES: ExpenseCategory[] = ["food", "activities", "transport", "lodging"];
const RECENT = 5;

const totalOf = (expenses: LocalExpense[]) =>
  expenses.reduce((acc, expense) => acc + expense.converted.amountMinor, 0);

/**
 * Saldos del viaje con los gastos y pagos locales. Las personas son las de los saldos guardados
 * (`saved`), en su orden; quien salga en un gasto nuevo sin estar ahí, al final.
 */
export function localBalances(
  expenses: LocalExpense[],
  settlements: LocalSettlement[],
  saved: Balances,
  meId: string | undefined,
): Balances {
  const { currency } = saved;
  const money = (amountMinor: number) => ({ amountMinor, currency });
  const balances = computeBalances(
    expenses.map((expense) => ({
      paidBy: expense.paidBy.participantId,
      converted: expense.converted,
      shares: expense.shares.map((share) => ({
        participantId: share.participantId,
        convertedMinor: share.converted.amountMinor,
      })),
    })),
    settlements.map((settlement) => ({
      from: settlement.from,
      to: settlement.to,
      amount: settlement.amount,
    })),
    saved.people.map((person) => person.participantId),
  );
  const known = new Set(saved.people.map((person) => person.participantId));
  const newcomers = [...balances.keys()]
    .filter((id) => !known.has(id))
    .map((participantId) => {
      const share = expenses
        .flatMap((expense) => [expense.paidBy, ...expense.shares])
        .find((person) => person.participantId === participantId);
      return {
        participantId,
        name: share?.name ?? "",
        kind: "member" as const,
        active: share?.active ?? true,
        balance: money(0),
      };
    });
  const myShare = expenses
    .flatMap((expense) => expense.shares)
    .filter((share) => share.participantId === meId)
    .reduce((acc, share) => acc + share.converted.amountMinor, 0);
  return {
    currency,
    total: money(totalOf(expenses)),
    myShare: money(myShare),
    people: [...saved.people, ...newcomers].map((person) => ({
      ...person,
      balance: money(balances.get(person.participantId) ?? 0),
    })),
    transfers: suggestTransfers(balances).map(({ from, to, amountMinor }) => ({
      from,
      to,
      amount: money(amountMinor),
    })),
    settlements,
  };
}

/** Resumen de Gastos con los gastos locales; «hoy» es el día del móvil, como pide la app. */
export function localSummary(
  expenses: LocalExpense[],
  balances: Balances,
  { meId, now = new Date() }: { meId: string | undefined; now?: Date },
): ExpensesSummary {
  const { currency } = balances;
  const money = (amountMinor: number) => ({ amountMinor, currency });
  const today = formatLocalDate(now);
  return {
    currency,
    total: money(totalOf(expenses)),
    today: money(
      totalOf(expenses.filter((expense) => formatLocalDate(new Date(expense.spentAt)) === today)),
    ),
    byCategory: CATEGORIES.flatMap((category) => {
      const inCategory = expenses.filter((expense) => expense.category === category);
      return inCategory.length === 0 ? [] : [{ category, total: money(totalOf(inCategory)) }];
    }),
    myBalance: balances.people.find((person) => person.participantId === meId)?.balance ?? money(0),
    recent: expenses.slice(0, RECENT),
  };
}

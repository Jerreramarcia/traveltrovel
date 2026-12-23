import type { Expense, Settlement } from "../domain/expense.js";
import type { ExpenseRepository } from "./expense-repository.js";
import { dayFormatter } from "./local-day.js";

/** Dos pagos iguales a menos de esto el uno del otro pueden ser el mismo. */
export const SETTLEMENT_DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Gastos del viaje que pueden ser el mismo que `expense` (dos personas lo apuntaron sin red): otro
 * id, el mismo pagador, el mismo importe en la misma divisa y el mismo día de `spentAt` en la zona
 * del viaje. Solo avisa: la app pregunta y nunca se borra nada aquí.
 */
export async function findPossibleDuplicates(
  repo: Pick<ExpenseRepository, "listExpenses">,
  expense: Expense,
  timeZone: string,
): Promise<string[]> {
  const dayIn = dayFormatter(timeZone);
  const day = dayIn(expense.spentAt);
  const others = await repo.listExpenses(expense.tripId);
  return others
    .filter(
      (o) =>
        o.id !== expense.id &&
        o.paidBy === expense.paidBy &&
        o.amount.amountMinor === expense.amount.amountMinor &&
        o.amount.currency === expense.amount.currency &&
        dayIn(o.spentAt) === day,
    )
    .map((o) => o.id);
}

/** Pagos del viaje con otro id, la misma pareja y el mismo importe a menos de 24 h de `recordedAt`. */
export async function findPossibleDuplicateSettlements(
  repo: Pick<ExpenseRepository, "listSettlements">,
  settlement: Settlement,
): Promise<string[]> {
  const others = await repo.listSettlements(settlement.tripId);
  return others
    .filter(
      (o) =>
        o.id !== settlement.id &&
        o.from === settlement.from &&
        o.to === settlement.to &&
        o.amount.amountMinor === settlement.amount.amountMinor &&
        o.amount.currency === settlement.amount.currency &&
        Math.abs(o.recordedAt.getTime() - settlement.recordedAt.getTime()) <
          SETTLEMENT_DUPLICATE_WINDOW_MS,
    )
    .map((o) => o.id);
}

import type { BalanceExpense, BalanceSettlement, Transfer } from "./types.js";

/**
 * Saldo de cada participante en la moneda del viaje: lo pagado − lo que le toca + pagos hechos
 * − pagos recibidos. Positivo, le deben; negativo, debe. Suma siempre 0 exacto. Quien aparece
 * en un gasto o un pago sin estar en `participants` también entra.
 */
export function computeBalances(
  expenses: BalanceExpense[],
  settlements: BalanceSettlement[],
  participants: string[],
): Map<string, number> {
  const balances = new Map<string, number>(participants.map((id) => [id, 0]));
  const add = (id: string, delta: number) => balances.set(id, (balances.get(id) ?? 0) + delta);
  for (const expense of expenses) {
    add(expense.paidBy, expense.converted.amountMinor);
    for (const share of expense.shares) add(share.participantId, -share.convertedMinor);
  }
  for (const settlement of settlements) {
    add(settlement.from, settlement.amount.amountMinor);
    add(settlement.to, -settlement.amount.amountMinor);
  }
  return balances;
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Pagos que dejan a todos a 0: el que más debe paga al que más le deben, y se repite. En un
 * empate va primero el `participantId` menor (comparación de texto).
 */
export function suggestTransfers(balances: Map<string, number>): Transfer[] {
  const debtors = [...balances]
    .filter(([, amount]) => amount < 0)
    .map(([id, amount]) => ({ id, amount: -amount }));
  const creditors = [...balances]
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => ({ id, amount }));
  const rank = (a: { id: string; amount: number }, b: { id: string; amount: number }) =>
    b.amount - a.amount || byId(a.id, b.id);
  const transfers: Transfer[] = [];
  for (;;) {
    debtors.sort(rank);
    creditors.sort(rank);
    const debtor = debtors[0];
    const creditor = creditors[0];
    if (!debtor || !creditor) return transfers;
    const amountMinor = Math.min(debtor.amount, creditor.amount);
    transfers.push({ from: debtor.id, to: creditor.id, amountMinor });
    debtor.amount -= amountMinor;
    creditor.amount -= amountMinor;
    if (debtor.amount === 0) debtors.shift();
    if (creditor.amount === 0) creditors.shift();
  }
}

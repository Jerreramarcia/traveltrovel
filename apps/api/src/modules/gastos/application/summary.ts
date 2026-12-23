import { DomainError, formatMoney, type Currency, type Money } from "@app/shared";
import { computeBalances, suggestTransfers } from "../domain/balances.js";
import type { Expense, ExpenseCategory, Settlement, Transfer } from "../domain/expense.js";
import { toExpenseView, type ExpenseDeps, type ExpenseView } from "./expense-use-cases.js";
import { toSettlementView, type SettlementView } from "./settlement-use-cases.js";
import { loadAccess, type TripAccess } from "./trip-participants.js";

/** El orden en que salen las categorías en el resumen. */
const CATEGORIES: ExpenseCategory[] = ["food", "activities", "transport", "lodging"];
const RECENT = 5;

/** Un importe en la moneda del viaje, con signo si es un saldo. */
const money = (amountMinor: number, currency: Currency): Money => ({ amountMinor, currency });

/** Todo lo que se calcula a partir de los gastos y los pagos del viaje, en cada lectura. */
async function tripState(deps: ExpenseDeps, access: TripAccess, tripId: string) {
  const [expenses, settlements] = await Promise.all([
    deps.repo.listExpenses(tripId),
    deps.repo.listSettlements(tripId),
  ]);
  const balances = computeBalances(
    expenses,
    settlements,
    access.people.people.map((p) => p.id),
  );
  return { expenses, settlements, balances };
}

const totalOf = (expenses: Expense[]) =>
  expenses.reduce((acc, e) => acc + e.converted.amountMinor, 0);

/** Formateador de días `YYYY-MM-DD` en una zona; lanza 400 si la zona no existe. */
function dayFormatter(tz: string): (date: Date) => string {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    throw new DomainError("INVALID_REQUEST", "Zona horaria no válida", 400);
  }
  return (date) => {
    const part = (type: string) =>
      formatter.formatToParts(date).find((p) => p.type === type)?.value;
    return `${part("year") ?? ""}-${part("month") ?? ""}-${part("day") ?? ""}`;
  };
}

export type SummaryView = {
  currency: Currency;
  total: Money;
  today: Money;
  byCategory: { category: ExpenseCategory; total: Money }[];
  /** Con signo: negativo si debe. */
  myBalance: Money;
  recent: ExpenseView[];
};

/** Resumen del viaje; «hoy» es el día actual en la zona `tz` del dispositivo. */
export async function getSummary(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  tz: string,
): Promise<SummaryView> {
  const dayIn = dayFormatter(tz);
  const access = await loadAccess(deps.participants, profileId, tripId, "read");
  const { expenses, balances } = await tripState(deps, access, tripId);
  const { currency } = access;
  const today = dayIn(deps.now());
  return {
    currency,
    total: money(totalOf(expenses), currency),
    today: money(totalOf(expenses.filter((e) => dayIn(e.spentAt) === today)), currency),
    byCategory: CATEGORIES.flatMap((category) => {
      const inCategory = expenses.filter((e) => e.category === category);
      return inCategory.length === 0
        ? []
        : [{ category, total: money(totalOf(inCategory), currency) }];
    }),
    myBalance: money(balances.get(access.me.id) ?? 0, currency),
    recent: expenses.slice(0, RECENT).map((e) => toExpenseView(e, access.people)),
  };
}

export type BalancesView = {
  currency: Currency;
  total: Money;
  myShare: Money;
  people: {
    participantId: string;
    name: string;
    kind: "member" | "guest";
    active: boolean;
    /** Con signo: positivo, le deben; negativo, debe. */
    balance: Money;
  }[];
  transfers: { from: string; to: string; amount: Money }[];
  settlements: SettlementView[];
};

/**
 * Saldos del viaje. Salen las personas activas y las que ya no están mientras tengan saldo
 * distinto de 0 (su deuda sigue ahí).
 */
export async function getBalances(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
): Promise<BalancesView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "read");
  const { expenses, settlements, balances } = await tripState(deps, access, tripId);
  const { currency } = access;
  const myShare = expenses
    .flatMap((e) => e.shares)
    .filter((s) => s.participantId === access.me.id)
    .reduce((acc, s) => acc + s.convertedMinor, 0);
  return {
    currency,
    total: money(totalOf(expenses), currency),
    myShare: money(myShare, currency),
    people: balancePeople(access, balances),
    transfers: suggestTransfers(balances).map(({ from, to, amountMinor }) => ({
      from,
      to,
      amount: money(amountMinor, currency),
    })),
    settlements: settlements.map((s: Settlement) => toSettlementView(s, access.people)),
  };
}

function balancePeople(access: TripAccess, balances: Map<string, number>): BalancesView["people"] {
  return access.people.people.flatMap((p) => {
    const balance = balances.get(p.id) ?? 0;
    if (p.leftAt !== null && balance === 0) return [];
    return [
      {
        participantId: p.id,
        name: p.name,
        kind: p.role === "guest" ? ("guest" as const) : ("member" as const),
        active: p.leftAt === null,
        balance: money(balance, access.currency),
      },
    ];
  });
}

/** `+12,30 €`, `-12,30 €` o `0,00 €`. */
function signed(m: Money): string {
  return `${m.amountMinor > 0 ? "+" : ""}${formatMoney(m)}`;
}

/**
 * Resumen en texto, en español, para compartir: nombre del viaje, total, una línea por persona con
 * su saldo y quién paga a quién. Es una acción de compartir: no la tiene `viewer`.
 */
export async function summaryText(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
): Promise<string> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  const { expenses, balances } = await tripState(deps, access, tripId);
  const { currency } = access;
  const transfers: Transfer[] = suggestTransfers(balances);
  const lines = [
    access.tripName,
    `Total: ${formatMoney(money(totalOf(expenses), currency))}`,
    "",
    ...balancePeople(access, balances).map((p) => `${p.name}: ${signed(p.balance)}`),
    "",
    "Quién paga a quién:",
    ...(transfers.length === 0
      ? ["Nadie debe nada."]
      : transfers.map(
          (t) =>
            `${access.people.name(t.from)} paga ${formatMoney(money(t.amountMinor, currency))} a ${access.people.name(t.to)}`,
        )),
  ];
  return lines.join("\n");
}

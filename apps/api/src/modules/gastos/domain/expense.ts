import type { Currency, ExpenseShare, Money, SplitInput, Transfer } from "@app/shared";

export type ExpenseCategory = "food" | "activities" | "transport" | "lodging";
export type SplitMode = "equal" | "exact";
export type RateSource = "provider" | "manual";
export type SettlementMethod = "cash" | "transfer" | "other";

export type Expense = {
  id: string;
  tripId: string;
  description: string;
  category: ExpenseCategory;
  amount: Money;
  /** El importe en la moneda del viaje. */
  converted: Money;
  /** Moneda del viaje por unidad mayor de la del gasto: decimal en texto, 12 decimales. */
  rate: string | null;
  rateDate: string | null;
  rateSource: RateSource;
  spentAt: Date;
  paidBy: string;
  stopId: string | null;
  splitMode: SplitMode;
  shares: ExpenseShare[];
  createdBy: string;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Pago entre dos participantes, siempre en la moneda del viaje. */
export type Settlement = {
  id: string;
  tripId: string;
  from: string;
  to: string;
  amount: Money;
  method: SettlementMethod;
  createdBy: string;
  createdAt: Date;
};

export type { Currency, ExpenseShare, SplitInput, Transfer };

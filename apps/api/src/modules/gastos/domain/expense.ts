import type { Currency, ExpenseShare, Money, SplitInput, Transfer } from "@app/shared";

export type ExpenseCategory = "food" | "activities" | "transport" | "lodging";
export type SplitMode = "equal" | "exact";
export type RateSource = "provider" | "manual";
export type SettlementMethod = "cash" | "transfer" | "other";

export type Expense = {
  id: string;
  tripId: string;
  /** Empieza en 1 y sube 1 en cada edición: la cola sin red edita y borra sobre una versión. */
  version: number;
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
  /** Cuándo se pagó: lo manda la app si se apuntó sin red; si no, al guardarlo. */
  recordedAt: Date;
  createdBy: string;
  createdAt: Date;
};

/** Lo que queda de un gasto borrado: para responder 410 con quién lo borró. */
export type ExpenseTombstone = {
  id: string;
  tripId: string;
  /** `null` si quien lo borró ya borró su cuenta. */
  deletedByProfileId: string | null;
  deletedAt: Date;
};

export type { Currency, ExpenseShare, SplitInput, Transfer };

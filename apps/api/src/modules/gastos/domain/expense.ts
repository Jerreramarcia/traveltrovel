import type { Currency, Money } from "@app/shared";

export type ExpenseCategory = "food" | "activities" | "transport" | "lodging";
export type SplitMode = "equal" | "exact";
export type RateSource = "provider" | "manual";
export type SettlementMethod = "cash" | "transfer" | "other";

/**
 * Parte de un gasto de un participante. `amountMinor` está en la divisa del gasto y
 * `convertedMinor` en la del viaje. `position` es su lugar en el orden del reparto.
 */
export type ExpenseShare = {
  participantId: string;
  position: number;
  amountMinor: number;
  convertedMinor: number;
};

/** Cómo se reparte un gasto, con ids de participante (la API pone los nombres después). */
export type SplitInput =
  | { mode: "equal"; participants: string[] }
  | { mode: "exact"; shares: { participantId: string; amountMinor: number }[] };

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

export type Transfer = { from: string; to: string; amountMinor: number };

export type { Currency };

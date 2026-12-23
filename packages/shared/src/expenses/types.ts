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

export type Transfer = { from: string; to: string; amountMinor: number };

/** Lo mínimo de un gasto que necesita `computeBalances`. */
export type BalanceExpense = {
  paidBy: string;
  converted: { amountMinor: number };
  shares: { participantId: string; convertedMinor: number }[];
};

/** Lo mínimo de un pago que necesita `computeBalances`. */
export type BalanceSettlement = {
  from: string;
  to: string;
  amount: { amountMinor: number };
};

import type { DomainEvent, Money } from "@app/shared";

/** Se publica tras apuntar un gasto: se avisa a los miembros con cuenta a quienes toca pagar. */
export type ExpenseAdded = DomainEvent & {
  type: "gastos.ExpenseAdded";
  tripId: string;
  tripName: string;
  expenseId: string;
  description: string;
  converted: Money;
  actorProfileId: string;
  recipientProfileIds: string[];
};

/** Se publica tras recordar un pago: se avisa a quien debe. */
export type PaymentReminded = DomainEvent & {
  type: "gastos.PaymentReminded";
  tripId: string;
  tripName: string;
  debtorProfileId: string;
  creditorName: string;
  /** Null si quien cobra es una persona sin cuenta. */
  creditorProfileId: string | null;
  amount: Money;
  actorProfileId: string;
  actorName: string;
};

export type GastosEvent = ExpenseAdded | PaymentReminded;

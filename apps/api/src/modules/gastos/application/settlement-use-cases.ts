import { DomainError, type Money } from "@app/shared";
import { computeBalances } from "../domain/balances.js";
import type { PaymentReminded } from "../domain/events.js";
import type { Settlement, SettlementMethod } from "../domain/expense.js";
import type { ExpenseDeps, PersonRef } from "./expense-use-cases.js";
import { loadAccess, type PeopleIndex } from "./trip-participants.js";

/** Un recordatorio por deuda (viaje, quien debe, quien cobra) cada 24 h. */
export const REMINDER_GAP_MS = 24 * 60 * 60 * 1000;

export type SettlementInput = {
  from: string;
  to: string;
  amountMinor: number;
  method: SettlementMethod;
};

export type SettlementView = {
  id: string;
  from: string;
  to: string;
  amount: Money;
  method: SettlementMethod;
  createdBy: PersonRef;
  createdAt: Date;
};

export function toSettlementView(s: Settlement, people: PeopleIndex): SettlementView {
  return {
    id: s.id,
    from: s.from,
    to: s.to,
    amount: s.amount,
    method: s.method,
    createdBy: { participantId: s.createdBy, name: people.name(s.createdBy) },
    createdAt: s.createdAt,
  };
}

/** Registra un pago entre dos personas del viaje (activas o no) en la moneda del viaje. */
export async function recordSettlement(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  input: SettlementInput,
): Promise<SettlementView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  if (input.from === input.to) {
    throw new DomainError(
      "INVALID_REQUEST",
      "Quien paga y quien cobra no pueden ser la misma persona",
      400,
    );
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new DomainError("INVALID_REQUEST", "El importe debe ser mayor que 0", 400);
  }
  if (!access.people.get(input.from) || !access.people.get(input.to)) {
    throw new DomainError("PARTICIPANT_NOT_ACTIVE", "Esa persona no es del viaje", 422);
  }
  const settlement: Settlement = {
    id: deps.newId(),
    tripId,
    from: input.from,
    to: input.to,
    amount: { amountMinor: input.amountMinor, currency: access.currency },
    method: input.method,
    createdBy: access.me.id,
    createdAt: deps.now(),
  };
  await deps.repo.insertSettlement(settlement);
  return toSettlementView(settlement, access.people);
}

/** Deshace cualquier pago del viaje. */
export async function undoSettlement(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  settlementId: string,
): Promise<void> {
  await loadAccess(deps.participants, profileId, tripId, "write");
  const found = await deps.repo.findSettlement(settlementId);
  if (!found || found.tripId !== tripId) throw new DomainError("NOT_FOUND", "No encontrado", 404);
  await deps.repo.deleteSettlement(settlementId);
}

/**
 * Avisa a quien debe (`from`) de lo que debe a quien cobra (`to`). Quien debe tiene que tener
 * cuenta y deber algo, y quien cobra, que le deban: si no, 409. Como mucho uno al día por deuda,
 * mande quien mande; el cupo solo se gasta cuando el aviso es válido.
 */
export async function remind(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  input: { from: string; to: string },
): Promise<void> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  const debtor = access.people.get(input.from);
  const creditor = access.people.get(input.to);
  if (!debtor || !creditor || debtor.leftAt !== null || creditor.leftAt !== null) {
    throw new DomainError("PARTICIPANT_NOT_ACTIVE", "Esa persona ya no está en el viaje", 422);
  }
  const noDebt = () => new DomainError("NO_PENDING_DEBT", "No hay ninguna deuda que recordar", 409);
  if (debtor.profileId === null || input.from === input.to) throw noDebt();

  const [expenses, settlements] = await Promise.all([
    deps.repo.listExpenses(tripId),
    deps.repo.listSettlements(tripId),
  ]);
  const balances = computeBalances(
    expenses,
    settlements,
    access.people.people.map((p) => p.id),
  );
  const owed = -(balances.get(input.from) ?? 0);
  const due = balances.get(input.to) ?? 0;
  if (owed <= 0 || due <= 0) throw noDebt();

  const now = deps.now();
  if (!(await deps.repo.touchReminder(tripId, input.from, input.to, now, REMINDER_GAP_MS))) {
    throw new DomainError("REMINDER_TOO_SOON", "Ya se recordó esta deuda hoy", 429);
  }
  const event: PaymentReminded = {
    type: "gastos.PaymentReminded",
    occurredAt: now,
    tripId,
    tripName: access.tripName,
    debtorProfileId: debtor.profileId,
    creditorName: creditor.name,
    creditorProfileId: creditor.profileId,
    amount: { amountMinor: Math.min(owed, due), currency: access.currency },
    actorProfileId: profileId,
    actorName: access.me.name,
  };
  await deps.events.publish(event);
}

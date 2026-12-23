import { computeBalances, DomainError, type Money } from "@app/shared";
import type { PaymentReminded } from "../domain/events.js";
import type { Settlement, SettlementMethod } from "../domain/expense.js";
import { findPossibleDuplicateSettlements } from "./duplicates.js";
import type { ExpenseDeps, PersonRef } from "./expense-use-cases.js";
import { loadAccess, type PeopleIndex, type TripAccess } from "./trip-participants.js";

/** Un recordatorio por deuda (viaje, quien debe, quien cobra) cada 24 h. */
export const REMINDER_GAP_MS = 24 * 60 * 60 * 1000;

export type SettlementInput = {
  from: string;
  to: string;
  amountMinor: number;
  method: SettlementMethod;
  /** El id (UUID v7) que eligió la app, para reintentar sin duplicar. */
  id?: string;
  /** Cuándo se pagó, si se apuntó sin red; si no, ahora. */
  recordedAt?: Date;
};

export type SettlementView = {
  id: string;
  from: string;
  to: string;
  amount: Money;
  method: SettlementMethod;
  recordedAt: Date;
  createdBy: PersonRef;
  createdAt: Date;
};

/** Un pago recién registrado, con los que pueden ser el mismo (aviso de repetido). */
export type CreatedSettlementView = SettlementView & { possibleDuplicateOf: string[] };

export function toSettlementView(s: Settlement, people: PeopleIndex): SettlementView {
  return {
    id: s.id,
    from: s.from,
    to: s.to,
    amount: s.amount,
    method: s.method,
    recordedAt: s.recordedAt,
    createdBy: { participantId: s.createdBy, name: people.name(s.createdBy) },
    createdAt: s.createdAt,
  };
}

const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);

/**
 * Un pago con un id que ya existe: si es el mismo (mismo viaje, mismo autor, misma pareja, importe
 * y método, y el mismo `recordedAt` si se mandó) es un reintento; si no, 409 `ID_CONFLICT`.
 */
function replayOf(
  existing: Settlement,
  access: TripAccess,
  tripId: string,
  input: SettlementInput,
): Settlement {
  if (
    existing.tripId !== tripId ||
    existing.createdBy !== access.me.id ||
    existing.from !== input.from ||
    existing.to !== input.to ||
    existing.amount.amountMinor !== input.amountMinor ||
    existing.method !== input.method ||
    (input.recordedAt !== undefined && input.recordedAt.getTime() !== existing.recordedAt.getTime())
  ) {
    throw idConflict();
  }
  return existing;
}

async function created(
  deps: ExpenseDeps,
  access: TripAccess,
  settlement: Settlement,
): Promise<CreatedSettlementView> {
  return {
    ...toSettlementView(settlement, access.people),
    possibleDuplicateOf: await findPossibleDuplicateSettlements(deps.repo, settlement),
  };
}

/** Cuánto puede adelantarse `recordedAt` a la hora del servidor (relojes del móvil desajustados). */
const RECORDED_AT_MAX_AHEAD_MS = 24 * 60 * 60 * 1000;

/**
 * Registra un pago entre dos personas del viaje (activas o no) en la moneda del viaje. Con
 * `input.id`, reintentar el mismo pago devuelve el ya guardado.
 */
export async function recordSettlement(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  input: SettlementInput,
): Promise<CreatedSettlementView> {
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
  if (
    input.recordedAt !== undefined &&
    input.recordedAt.getTime() > deps.now().getTime() + RECORDED_AT_MAX_AHEAD_MS
  ) {
    throw new DomainError("INVALID_REQUEST", "La hora del pago está demasiado en el futuro", 400);
  }
  if (input.id !== undefined) {
    const existing = await deps.repo.findSettlement(input.id);
    if (existing) return created(deps, access, replayOf(existing, access, tripId, input));
  }
  if (!access.people.get(input.from) || !access.people.get(input.to)) {
    throw new DomainError("PARTICIPANT_NOT_ACTIVE", "Esa persona no es del viaje", 422);
  }
  const now = deps.now();
  const settlement: Settlement = {
    id: input.id ?? deps.newId(),
    tripId,
    from: input.from,
    to: input.to,
    amount: { amountMinor: input.amountMinor, currency: access.currency },
    method: input.method,
    recordedAt: input.recordedAt ?? now,
    createdBy: access.me.id,
    createdAt: now,
  };
  if (!(await deps.repo.insertSettlement(settlement))) {
    // Otra petición guardó ese id entre la comprobación y la escritura.
    const existing = await deps.repo.findSettlement(settlement.id);
    if (!existing) throw idConflict();
    return created(deps, access, replayOf(existing, access, tripId, input));
  }
  return created(deps, access, settlement);
}

/**
 * Deshace cualquier pago del viaje. Es idempotente: si el pago ya no está (o no es de este viaje),
 * no hace nada; quien no es miembro sigue recibiendo 404 de `loadAccess`.
 */
export async function undoSettlement(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  settlementId: string,
): Promise<void> {
  await loadAccess(deps.participants, profileId, tripId, "write");
  const found = await deps.repo.findSettlement(settlementId);
  if (!found || found.tripId !== tripId) return;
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

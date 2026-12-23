import { DomainError, type Currency, type Money } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import { convert, crossRate } from "../domain/rates.js";
import { buildShares } from "../domain/shares.js";
import type { ExpenseAdded } from "../domain/events.js";
import type {
  Expense,
  ExpenseCategory,
  RateSource,
  SplitInput,
  SplitMode,
} from "../domain/expense.js";
import type { ExchangeRates } from "./exchange-rates.js";
import type { ExpenseRepository } from "./expense-repository.js";
import {
  loadAccess,
  type ParticipantInfo,
  type PeopleIndex,
  type TripAccess,
  type TripParticipants,
} from "./trip-participants.js";

export type ExpenseDeps = {
  repo: ExpenseRepository;
  participants: TripParticipants;
  rates: ExchangeRates;
  events: EventBus;
  newId(): string;
  now(): Date;
};

export type ExpenseInput = {
  description: string;
  category: ExpenseCategory;
  amount: Money;
  spentAt: Date;
  paidBy: string;
  stopId: string | null;
  split: SplitInput;
  /** Importe cobrado en la moneda del viaje: fija el tipo a mano. */
  chargedMinor?: number;
};

export type PersonRef = { participantId: string; name: string };

/** Un gasto con los nombres y el estado de las personas, listo para la respuesta. */
export type ExpenseView = {
  id: string;
  tripId: string;
  description: string;
  category: ExpenseCategory;
  amount: Money;
  converted: Money;
  rate: string | null;
  rateDate: string | null;
  rateSource: RateSource;
  spentAt: Date;
  paidBy: PersonRef & { active: boolean };
  stopId: string | null;
  splitMode: SplitMode;
  shares: (PersonRef & { active: boolean; amount: Money; converted: Money })[];
  createdBy: PersonRef;
  updatedBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
};

export function toExpenseView(e: Expense, people: PeopleIndex): ExpenseView {
  const ref = (participantId: string): PersonRef => ({
    participantId,
    name: people.name(participantId),
  });
  const tripCurrency = e.converted.currency;
  return {
    id: e.id,
    tripId: e.tripId,
    description: e.description,
    category: e.category,
    amount: e.amount,
    converted: e.converted,
    rate: e.rate,
    rateDate: e.rateDate,
    rateSource: e.rateSource,
    spentAt: e.spentAt,
    paidBy: { ...ref(e.paidBy), active: people.isActive(e.paidBy) },
    stopId: e.stopId,
    splitMode: e.splitMode,
    shares: e.shares.map((s) => ({
      ...ref(s.participantId),
      active: people.isActive(s.participantId),
      amount: { amountMinor: s.amountMinor, currency: e.amount.currency },
      converted: { amountMinor: s.convertedMinor, currency: tripCurrency },
    })),
    createdBy: ref(e.createdBy),
    updatedBy: e.updatedBy === null ? null : ref(e.updatedBy),
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const notActive = () =>
  new DomainError("PARTICIPANT_NOT_ACTIVE", "Esa persona ya no está en el viaje", 422);

/** El día de `spentAt` en UTC, que es el del tipo de cambio. */
const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * El pagador y quienes reparten deben estar activos, salvo que ya estuvieran en este gasto con ese
 * mismo papel (guardar una edición sin tocarlos no puede fallar porque alguien salió); quien no
 * es del viaje nunca vale.
 */
function checkActive(people: PeopleIndex, input: ExpenseInput, existing: Expense | null): void {
  const keptPayer = existing?.paidBy;
  if (!people.get(input.paidBy)) throw notActive();
  if (!people.isActive(input.paidBy) && keptPayer !== input.paidBy) throw notActive();
  const keptShares = new Set(existing?.shares.map((s) => s.participantId));
  const ids =
    input.split.mode === "equal"
      ? input.split.participants
      : input.split.shares.map((s) => s.participantId);
  for (const id of ids) {
    if (!people.get(id)) throw notActive();
    if (!people.isActive(id) && !keptShares.has(id)) throw notActive();
  }
}

type Pricing = {
  convertedMinor: number;
  rate: string | null;
  rateDate: string | null;
  rateSource: RateSource;
};

/**
 * El convertido y el tipo de un gasto. Va fuera de la transacción: pide el tipo a un puerto, y en
 * Workers la única conexión de la petición la ocuparía la transacción entera.
 */
async function priceOf(
  deps: ExpenseDeps,
  tripCurrency: Currency,
  input: ExpenseInput,
  existing: Expense | null,
): Promise<Pricing> {
  const { amount } = input;
  if (
    existing &&
    input.chargedMinor === undefined &&
    existing.amount.amountMinor === amount.amountMinor &&
    existing.amount.currency === amount.currency &&
    utcDay(existing.spentAt) === utcDay(input.spentAt)
  ) {
    return {
      convertedMinor: existing.converted.amountMinor,
      rate: existing.rate,
      rateDate: existing.rateDate,
      rateSource: existing.rateSource,
    };
  }
  if (amount.currency === tripCurrency) {
    return {
      convertedMinor: amount.amountMinor,
      rate: "1",
      rateDate: null,
      rateSource: "provider",
    };
  }
  if (input.chargedMinor !== undefined) {
    return {
      convertedMinor: input.chargedMinor,
      rate: null,
      rateDate: null,
      rateSource: "manual",
    };
  }
  const { rates, publishedDate } = await deps.rates.eurRatesOn(utcDay(input.spentAt));
  const rate = crossRate(rates, amount.currency, tripCurrency);
  return {
    convertedMinor: overflowAsInvalid(() =>
      convert(amount.amountMinor, amount.currency, tripCurrency, rate),
    ),
    rate,
    rateDate: publishedDate,
    rateSource: "provider",
  };
}

/**
 * Un importe dentro del contrato puede salirse de lo que un número entero seguro guarda al
 * convertirlo (10^12 JPY en un viaje en IDR): el dominio lanza `RangeError`, que aquí es un 400.
 */
function overflowAsInvalid<T>(compute: () => T): T {
  try {
    return compute();
  } catch (error) {
    if (error instanceof RangeError) {
      throw new DomainError(
        "INVALID_REQUEST",
        "El importe es demasiado grande para convertirlo",
        400,
      );
    }
    throw error;
  }
}

function checkInput(input: ExpenseInput): void {
  const ok = (n: number) => Number.isSafeInteger(n) && n > 0;
  if (
    !ok(input.amount.amountMinor) ||
    (input.chargedMinor !== undefined && !ok(input.chargedMinor))
  ) {
    throw new DomainError("INVALID_REQUEST", "El importe debe ser mayor que 0", 400);
  }
}

function build(
  deps: ExpenseDeps,
  access: TripAccess,
  tripId: string,
  input: ExpenseInput,
  pricing: Pricing,
  existing: Expense | null,
): Expense {
  const order = [...access.people.people]
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id))
    .map((p) => p.id);
  const shares = overflowAsInvalid(() =>
    buildShares({
      totalMinor: input.amount.amountMinor,
      convertedMinor: pricing.convertedMinor,
      split: input.split,
      order,
    }),
  );
  const now = deps.now();
  return {
    id: existing?.id ?? deps.newId(),
    tripId,
    description: input.description,
    category: input.category,
    amount: { ...input.amount },
    converted: { amountMinor: pricing.convertedMinor, currency: access.currency },
    rate: pricing.rate,
    rateDate: pricing.rateDate,
    rateSource: pricing.rateSource,
    spentAt: input.spentAt,
    paidBy: input.paidBy,
    stopId: input.stopId,
    splitMode: input.split.mode,
    shares,
    createdBy: existing?.createdBy ?? access.me.id,
    updatedBy: existing ? access.me.id : null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/**
 * Se autoriza y se pide el tipo antes de la transacción; dentro solo se usa el repositorio de la
 * transacción. No se bloquea la fila del viaje (es de `viajes`, y `gastos` no puede tocarla): si
 * alguien cambia la moneda del viaje justo entre la lectura y la escritura, el gasto queda en la
 * moneda antigua. Es la misma carrera que ya aceptan archivar y borrar, y cambiar la moneda con
 * gastos ya se rechaza, así que solo cabe en esa ventana mínima.
 */
export async function createExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  input: ExpenseInput,
): Promise<ExpenseView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  checkInput(input);
  checkActive(access.people, input, null);
  const pricing = await priceOf(deps, access.currency, input, null);
  const expense = build(deps, access, tripId, input, pricing, null);
  await deps.repo.withTransaction((tx) => tx.insertExpense(expense));

  const recipientProfileIds = [
    ...new Set(
      expense.shares.flatMap((s) => {
        const person: ParticipantInfo | undefined = access.people.get(s.participantId);
        return person?.profileId && person.leftAt === null && person.profileId !== profileId
          ? [person.profileId]
          : [];
      }),
    ),
  ];
  const event: ExpenseAdded = {
    type: "gastos.ExpenseAdded",
    occurredAt: expense.createdAt,
    tripId,
    tripName: access.tripName,
    expenseId: expense.id,
    description: expense.description,
    converted: expense.converted,
    actorProfileId: profileId,
    recipientProfileIds,
  };
  await deps.events.publish(event);
  return toExpenseView(expense, access.people);
}

async function loadExpense(repo: ExpenseRepository, tripId: string, id: string): Promise<Expense> {
  const expense = await repo.findExpense(id);
  if (!expense || expense.tripId !== tripId) throw notFound();
  return expense;
}

/** Edita cualquier gasto del viaje (escriben todos menos `viewer`). Misma carrera que `createExpense`. */
export async function updateExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  expenseId: string,
  input: ExpenseInput,
): Promise<ExpenseView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  const existing = await loadExpense(deps.repo, tripId, expenseId);
  checkInput(input);
  checkActive(access.people, input, existing);
  const pricing = await priceOf(deps, access.currency, input, existing);
  const expense = build(deps, access, tripId, input, pricing, existing);
  await deps.repo.withTransaction(async (tx) => {
    // Si lo borraron entretanto, no se resucita.
    await loadExpense(tx, tripId, expenseId);
    await tx.updateExpense(expense);
  });
  return toExpenseView(expense, access.people);
}

export async function deleteExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  expenseId: string,
): Promise<void> {
  await loadAccess(deps.participants, profileId, tripId, "write");
  await loadExpense(deps.repo, tripId, expenseId);
  await deps.repo.withTransaction((tx) => tx.deleteExpense(expenseId));
}

export async function getExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  expenseId: string,
): Promise<ExpenseView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "read");
  return toExpenseView(await loadExpense(deps.repo, tripId, expenseId), access.people);
}

export async function listExpenses(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
): Promise<ExpenseView[]> {
  const access = await loadAccess(deps.participants, profileId, tripId, "read");
  const expenses = await deps.repo.listExpenses(tripId);
  return expenses.map((e) => toExpenseView(e, access.people));
}

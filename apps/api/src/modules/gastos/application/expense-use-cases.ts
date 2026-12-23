import {
  buildShares,
  convert,
  crossRate,
  DomainError,
  type Currency,
  type Money,
} from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { ExpenseAdded } from "../domain/events.js";
import type {
  Expense,
  ExpenseCategory,
  RateSource,
  SplitInput,
  SplitMode,
} from "../domain/expense.js";
import { findPossibleDuplicates } from "./duplicates.js";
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
  /** Solo al crear: el id (UUID v7) que eligió la app, para reintentar sin duplicar. */
  id?: string;
};

export type PersonRef = { participantId: string; name: string };

/** Un gasto con los nombres y el estado de las personas, listo para la respuesta. */
export type ExpenseView = {
  id: string;
  tripId: string;
  version: number;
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
    version: e.version,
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

/** Un gasto recién creado, con los que pueden ser el mismo (aviso de repetido). */
export type CreatedExpenseView = ExpenseView & { possibleDuplicateOf: string[] };

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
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
    id: existing?.id ?? input.id ?? deps.newId(),
    tripId,
    version: existing ? existing.version + 1 : 1,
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
 * Lo que se pidió, normalizado para comparar una creación repetida con lo guardado: el reparto
 * sin orden, y el importe cobrado solo si cuenta (en la moneda del viaje no se usa).
 */
function inputContent(input: ExpenseInput, tripCurrency: Currency): string {
  const split =
    input.split.mode === "equal"
      ? [...input.split.participants].sort()
      : input.split.shares.map((s) => `${s.participantId}:${String(s.amountMinor)}`).sort();
  const charged = input.amount.currency === tripCurrency ? null : (input.chargedMinor ?? null);
  return contentKey(input, input.split.mode, split, charged);
}

/** Lo guardado, en la misma forma que `inputContent`. */
function storedContent(e: Expense): string {
  const split =
    e.splitMode === "equal"
      ? e.shares.map((s) => s.participantId).sort()
      : e.shares.map((s) => `${s.participantId}:${String(s.amountMinor)}`).sort();
  const charged = e.rateSource === "manual" ? e.converted.amountMinor : null;
  return contentKey(e, e.splitMode, split, charged);
}

function contentKey(
  c: Pick<Expense, "description" | "category" | "amount" | "spentAt" | "paidBy" | "stopId">,
  mode: SplitMode,
  split: string[],
  charged: number | null,
): string {
  return JSON.stringify([
    c.description,
    c.category,
    c.amount.amountMinor,
    c.amount.currency,
    c.spentAt.getTime(),
    c.paidBy,
    c.stopId,
    mode,
    split,
    charged,
  ]);
}

/**
 * Una creación con un id que ya existe: si es la misma (mismo viaje, mismo autor y mismo
 * contenido) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
 */
function replayOf(
  existing: Expense,
  access: TripAccess,
  tripId: string,
  input: ExpenseInput,
): Expense {
  if (
    existing.tripId !== tripId ||
    existing.createdBy !== access.me.id ||
    storedContent(existing) !== inputContent(input, access.currency)
  ) {
    throw idConflict();
  }
  return existing;
}

/** Con un id ya usado: el gasto guardado si es un reintento; 409 si no o si ya se borró. */
async function findReplay(
  repo: ExpenseRepository,
  access: TripAccess,
  tripId: string,
  input: ExpenseInput & { id: string },
): Promise<Expense | null> {
  const existing = await repo.findExpense(input.id);
  if (existing) return replayOf(existing, access, tripId, input);
  if (await repo.findTombstone(input.id)) throw idConflict();
  return null;
}

async function created(
  deps: ExpenseDeps,
  access: TripAccess,
  expense: Expense,
): Promise<CreatedExpenseView> {
  return {
    ...toExpenseView(expense, access.people),
    possibleDuplicateOf: await findPossibleDuplicates(deps.repo, expense, access.timeZone),
  };
}

/**
 * Se autoriza y se pide el tipo antes de la transacción; dentro solo se usa el repositorio de la
 * transacción. No se bloquea la fila del viaje (es de `viajes`, y `gastos` no puede tocarla): si
 * alguien cambia la moneda del viaje justo entre la lectura y la escritura, el gasto queda en la
 * moneda antigua. Es la misma carrera que ya aceptan archivar y borrar, y cambiar la moneda con
 * gastos ya se rechaza, así que solo cabe en esa ventana mínima.
 *
 * Con `input.id`, reintentar la misma creación devuelve el gasto ya guardado (sin volver a avisar)
 * y cualquier otro choque de id es 409 `ID_CONFLICT`.
 */
export async function createExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  input: ExpenseInput,
): Promise<CreatedExpenseView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  checkInput(input);
  const clientId = input.id;
  if (clientId !== undefined) {
    const replay = await findReplay(deps.repo, access, tripId, { ...input, id: clientId });
    if (replay) return created(deps, access, replay);
  }
  checkActive(access.people, input, null);
  const pricing = await priceOf(deps, access.currency, input, null);
  const expense = build(deps, access, tripId, input, pricing, null);
  const raced = await deps.repo.withTransaction(async (tx) => {
    // Lo pudieron borrar entre la comprobación y la escritura: su id no vuelve.
    if (clientId !== undefined && (await tx.findTombstone(clientId))) throw idConflict();
    if (await tx.insertExpense(expense)) return null;
    // Otra petición guardó ese id entre la comprobación y la escritura.
    const existing = await tx.findExpense(expense.id);
    if (!existing) throw idConflict();
    return existing;
  });
  if (raced) return created(deps, access, replayOf(raced, access, tripId, input));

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
  return created(deps, access, expense);
}

async function loadExpense(repo: ExpenseRepository, tripId: string, id: string): Promise<Expense> {
  const expense = await repo.findExpense(id);
  if (!expense || expense.tripId !== tripId) throw notFound();
  return expense;
}

/**
 * El gasto que se va a editar o borrar. Si ya no está y tiene lápida en este viaje, 410
 * `EXPENSE_DELETED` con quién lo borró; si nunca existió aquí, 404. Con `baseVersion` distinta de
 * la actual, 409 `EXPENSE_CHANGED` con el gasto como está ahora. Sin `baseVersion` gana el último
 * (las apps instaladas antes de la fase 5 no la mandan).
 */
async function loadCurrent(
  repo: ExpenseRepository,
  people: PeopleIndex,
  tripId: string,
  expenseId: string,
  baseVersion: number | undefined,
  options: { lock?: boolean } = {},
): Promise<Expense> {
  const expense = await repo.findExpense(expenseId, options);
  if (expense) {
    if (expense.tripId !== tripId) throw notFound();
    if (baseVersion !== undefined && baseVersion !== expense.version) {
      throw new DomainError("EXPENSE_CHANGED", "Alguien cambió este gasto", 409, {
        current: toExpenseView(expense, people),
      });
    }
    return expense;
  }
  const tombstone = await repo.findTombstone(expenseId);
  if (tombstone?.tripId === tripId) {
    throw new DomainError("EXPENSE_DELETED", "Este gasto ya se borró", 410, {
      deletedBy: { name: people.nameOfProfile(tombstone.deletedByProfileId) },
    });
  }
  throw notFound();
}

/**
 * Edita cualquier gasto del viaje (escriben todos menos `viewer`). Misma carrera que
 * `createExpense`. Dentro de la transacción se bloquea la fila y se vuelve a mirar: la versión sube
 * de una en una aunque dos ediciones lleguen a la vez, y un gasto borrado entretanto no se resucita.
 */
export async function updateExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  expenseId: string,
  input: ExpenseInput,
  baseVersion?: number,
): Promise<ExpenseView> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  const existing = await loadCurrent(deps.repo, access.people, tripId, expenseId, baseVersion);
  checkInput(input);
  checkActive(access.people, input, existing);
  const pricing = await priceOf(deps, access.currency, input, existing);
  const draft = build(deps, access, tripId, input, pricing, existing);
  const expense = await deps.repo.withTransaction(async (tx) => {
    const current = await loadCurrent(tx, access.people, tripId, expenseId, baseVersion, {
      lock: true,
    });
    const next: Expense = { ...draft, version: current.version + 1 };
    await tx.updateExpense(next);
    return next;
  });
  return toExpenseView(expense, access.people);
}

/** Borra el gasto y deja su lápida en la misma transacción. Mismas reglas que `updateExpense`. */
export async function deleteExpense(
  deps: ExpenseDeps,
  profileId: string,
  tripId: string,
  expenseId: string,
  baseVersion?: number,
): Promise<void> {
  const access = await loadAccess(deps.participants, profileId, tripId, "write");
  await loadCurrent(deps.repo, access.people, tripId, expenseId, baseVersion);
  await deps.repo.withTransaction(async (tx) => {
    await loadCurrent(tx, access.people, tripId, expenseId, baseVersion, { lock: true });
    await tx.deleteExpense({
      id: expenseId,
      tripId,
      deletedByProfileId: profileId,
      deletedAt: deps.now(),
    });
  });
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

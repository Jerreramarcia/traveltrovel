import { addAccountDataCleaner, kvStore } from "../../sinconexion";
import type { Expense } from "../api";

// Cola de cambios de gastos y pagos hechos sin red (spec §2.5), una por cuenta: `outbox.<profileId>.v1`
// en el almacén clave-valor del móvil (SQLite). Sobrevive a cerrar la app y se envía en orden al
// volver la red (`syncOutbox`). Nunca se registra lo que lleva (importes, descripciones).

export type OutboxKind =
  "createExpense" | "updateExpense" | "deleteExpense" | "recordSettlement" | "undoSettlement";

/** Por qué un cambio espera a que la persona decida («Cambios por revisar»). */
export type Review =
  | { reason: "duplicate"; otherIds: string[] }
  | { reason: "changed"; current: Expense }
  | { reason: "deleted"; deletedBy: string }
  | { reason: "rejected"; status: number; code: string };

export type OutboxEntry = {
  seq: number;
  tripId: string;
  kind: OutboxKind;
  /** Id del gasto o del pago (el de una creación lo elige el móvil: UUID v7). */
  targetId: string;
  /** Cuerpo de crear o editar (`ExpenseInput` o `SettlementInput`, sin `id`). */
  payload?: unknown;
  /** Versión del gasto sobre la que se hizo el cambio (editar y borrar). */
  baseVersion?: number;
  queuedAt: string;
  status: "pending" | "sending" | "review";
  review?: Review;
  /**
   * Se intentó enviar y no llegó la respuesta (red caída o app cerrada a mitad): el servidor
   * puede tenerlo ya. Una creación así que choca de id (`ID_CONFLICT`) se reenvía como edición.
   */
  attempted?: true;
  /**
   * Fallos pasajeros del servidor (5xx, 429, 408) seguidos al enviarla. Al llegar a
   * `MAX_TRANSIENT_FAILURES` pasa a revisión: una entrada nunca bloquea la cola para siempre. Sin
   * red no cuenta.
   */
  failures?: number;
};

export type NewOutboxEntry = Pick<OutboxEntry, "tripId" | "kind" | "targetId"> &
  Partial<Pick<OutboxEntry, "payload" | "baseVersion" | "attempted">>;

type Stored = { nextSeq: number; entries: OutboxEntry[] };

export const outboxKey = (profileId: string) => `outbox.${profileId}.v1`;

const memory = new Map<string, Stored>();
const listeners = new Set<() => void>();
let chain: Promise<unknown> = Promise.resolve();

/** Una operación cada vez: leer, cambiar y guardar no se mezclan con otra. */
function locked<T>(run: () => Promise<T>): Promise<T> {
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

function parse(raw: string | null): Stored {
  if (raw === null) return { nextSeq: 1, entries: [] };
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    if (Array.isArray(value.entries) && typeof value.nextSeq === "number") {
      // Lo que se estaba enviando cuando se cerró la app vuelve a la cola: puede haber llegado.
      const entries = value.entries.map((entry) =>
        entry.status === "sending"
          ? { ...entry, status: "pending" as const, attempted: true as const }
          : entry,
      );
      return { nextSeq: value.nextSeq, entries };
    }
  } catch {
    // Contenido corrupto: se trata como una cola vacía.
  }
  return { nextSeq: 1, entries: [] };
}

async function load(profileId: string): Promise<Stored> {
  const cached = memory.get(profileId);
  if (cached !== undefined) return cached;
  const stored = parse(await kvStore.getItem(outboxKey(profileId)));
  memory.set(profileId, stored);
  // Quien pintaba sin la cola (aún no leída) vuelve a pintar con ella.
  notify();
  return stored;
}

/** Primero el disco: si no se puede guardar, la memoria sigue igual que lo guardado. */
async function save(profileId: string, stored: Stored): Promise<void> {
  await kvStore.setItem(outboxKey(profileId), JSON.stringify(stored));
  memory.set(profileId, stored);
  notify();
}

/** Cambia la cola de una cuenta (`change` devuelve las entradas nuevas, o null si no cambia). */
function edit(
  profileId: string,
  change: (stored: Stored) => OutboxEntry[] | null,
  nextSeq?: (stored: Stored) => number,
): Promise<void> {
  return locked(async () => {
    const stored = await load(profileId);
    const entries = change(stored);
    if (entries === null) return;
    await save(profileId, { nextSeq: nextSeq?.(stored) ?? stored.nextSeq, entries });
  });
}

/** Entradas de la cola de una cuenta, en orden de `seq`. */
export async function readOutbox(profileId: string): Promise<OutboxEntry[]> {
  return await locked(async () => (await load(profileId)).entries);
}

/** Lo que ya se leyó de la cola de una cuenta (sin esperar al disco), o undefined. */
export function peekOutbox(profileId: string): OutboxEntry[] | undefined {
  return memory.get(profileId)?.entries;
}

/** Avisa de cada cambio en cualquier cola. Devuelve la baja. */
export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * La entrada sin enviar del mismo gasto o pago con la que se junta un cambio nuevo. Solo las
 * `pending`: una que se está enviando o espera revisión no se toca.
 */
function mergeTarget(entries: OutboxEntry[], entry: NewOutboxEntry): OutboxEntry | undefined {
  return [...entries]
    .reverse()
    .find(
      (other) =>
        other.status === "pending" &&
        other.tripId === entry.tripId &&
        other.targetId === entry.targetId,
    );
}

/**
 * Junta `entry` con lo pendiente del mismo gasto o pago. Devuelve las entradas nuevas, o null si
 * va al final como una entrada más.
 */
function merged(entries: OutboxEntry[], entry: NewOutboxEntry): OutboxEntry[] | null {
  const previous = mergeTarget(entries, entry);
  if (previous === undefined) return null;
  const replace = (next: OutboxEntry | null) =>
    entries.flatMap((other) => (other === previous ? (next === null ? [] : [next]) : [other]));
  if (previous.attempted === true) {
    // Puede estar ya en el servidor: nunca se anula ni se cambia su base. Solo una creación
    // absorbe una edición (si choca su id al reenviarla, se manda como edición de la versión 1);
    // lo demás va detrás, y la versión que devuelva el servidor pasa a lo siguiente.
    return entry.kind === "updateExpense" && previous.kind === "createExpense"
      ? replace({ ...previous, payload: entry.payload })
      : null;
  }
  if (entry.kind === "updateExpense") {
    // crear + editar = crear con lo último; editar + editar = editar con la primera versión.
    if (previous.kind === "createExpense" || previous.kind === "updateExpense") {
      return replace({ ...previous, payload: entry.payload });
    }
  }
  if (entry.kind === "deleteExpense") {
    // crear + borrar = nada; editar + borrar = borrar con la versión de la edición.
    if (previous.kind === "createExpense") return replace(null);
    if (previous.kind === "updateExpense") {
      const { seq, tripId, targetId, baseVersion, queuedAt, status } = previous;
      return replace({
        seq,
        tripId,
        kind: "deleteExpense",
        targetId,
        ...(baseVersion === undefined ? {} : { baseVersion }),
        queuedAt,
        status,
      });
    }
  }
  // registrar + deshacer el mismo pago = nada.
  if (entry.kind === "undoSettlement" && previous.kind === "recordSettlement") {
    return replace(null);
  }
  return null;
}

/** Guarda un cambio sin enviar, juntándolo con lo pendiente del mismo gasto o pago. */
export function enqueue(profileId: string, entry: NewOutboxEntry): Promise<void> {
  let appended = false;
  return edit(
    profileId,
    ({ nextSeq, entries }) => {
      const joined = merged(entries, entry);
      if (joined !== null) return joined;
      appended = true;
      return [...entries, newEntry(nextSeq, entry, "pending")];
    },
    ({ nextSeq }) => (appended ? nextSeq + 1 : nextSeq),
  );
}

/** Guarda un cambio que ya espera a la persona (p. ej. con red, un aviso de repetido). */
export function addReview(profileId: string, entry: NewOutboxEntry, review: Review): Promise<void> {
  return edit(
    profileId,
    ({ nextSeq, entries }) => [...entries, { ...newEntry(nextSeq, entry, "review"), review }],
    ({ nextSeq }) => nextSeq + 1,
  );
}

function newEntry(seq: number, entry: NewOutboxEntry, status: OutboxEntry["status"]): OutboxEntry {
  return {
    seq,
    tripId: entry.tripId,
    kind: entry.kind,
    targetId: entry.targetId,
    ...(entry.payload === undefined ? {} : { payload: entry.payload }),
    ...(entry.baseVersion === undefined ? {} : { baseVersion: entry.baseVersion }),
    queuedAt: new Date().toISOString(),
    status,
    ...(entry.attempted === true ? { attempted: true as const } : {}),
  };
}

/** Cambia una entrada por su `seq` (si ya no está, no hace nada). */
export function updateOutboxEntry(
  profileId: string,
  seq: number,
  patch: Partial<Omit<OutboxEntry, "seq">>,
): Promise<void> {
  return edit(profileId, ({ entries }) =>
    entries.some((entry) => entry.seq === seq)
      ? entries.map((entry) => (entry.seq === seq ? { ...entry, ...patch } : entry))
      : null,
  );
}

/** Cambia de golpe las entradas que cumplen `match` (si no hay ninguna, no hace nada). */
export function updateOutboxEntries(
  profileId: string,
  match: (entry: OutboxEntry) => boolean,
  patch: (entry: OutboxEntry) => Partial<Omit<OutboxEntry, "seq">>,
): Promise<void> {
  return edit(profileId, ({ entries }) =>
    entries.some(match)
      ? entries.map((entry) => (match(entry) ? { ...entry, ...patch(entry) } : entry))
      : null,
  );
}

/** Quita una entrada por su `seq`. */
export function removeOutboxEntry(profileId: string, seq: number): Promise<void> {
  return edit(profileId, ({ entries }) =>
    entries.some((entry) => entry.seq === seq)
      ? entries.filter((entry) => entry.seq !== seq)
      : null,
  );
}

/**
 * Devuelve a la cola una entrada por revisar (la persona decidió seguir adelante): pendiente, sin
 * su motivo ni sus fallos. `baseVersion` cambia la versión sobre la que se envía.
 */
export function requeueReview(
  profileId: string,
  seq: number,
  patch: { baseVersion?: number } = {},
): Promise<void> {
  return edit(profileId, ({ entries }) =>
    entries.some((entry) => entry.seq === seq)
      ? entries.map((entry) => {
          if (entry.seq !== seq) return entry;
          const next: OutboxEntry = { ...entry, ...patch, status: "pending" };
          delete next.review;
          delete next.failures;
          return next;
        })
      : null,
  );
}

/**
 * Resuelve una entrada por revisar de una vez (un solo guardado: nunca queda a medias): la quita,
 * con lo que se encoló después para el mismo gasto o pago si `dependents` (lo normal; sin ella
 * solo acabaría rechazado, 404), y añade `append` al final de la cola si se da.
 */
export function resolveReview(
  profileId: string,
  seq: number,
  { dependents = true, append }: { dependents?: boolean; append?: NewOutboxEntry } = {},
): Promise<void> {
  let appended = false;
  return edit(
    profileId,
    ({ nextSeq, entries }) => {
      const target = entries.find((entry) => entry.seq === seq);
      if (target === undefined) return null;
      const kept = entries.filter(
        (entry) =>
          entry.seq !== seq &&
          !(
            dependents &&
            entry.seq > seq &&
            entry.tripId === target.tripId &&
            entry.targetId === target.targetId
          ),
      );
      if (append === undefined) return kept;
      appended = true;
      return [...kept, newEntry(nextSeq, append, "pending")];
    },
    ({ nextSeq }) => (appended ? nextSeq + 1 : nextSeq),
  );
}

/** Descarta una entrada por revisar (y, por defecto, lo que dependía de ella). */
export function discardReview(
  profileId: string,
  seq: number,
  options: { dependents?: boolean } = {},
): Promise<void> {
  return resolveReview(profileId, seq, options);
}

/**
 * La siguiente entrada que enviar (la de menor `seq` pendiente y sin un cambio por revisar delante
 * para el mismo gasto o pago), ya marcada como
 * `sending` para que ningún cambio nuevo se junte con ella mientras viaja. Null si no queda nada.
 */
export function claimNext(profileId: string): Promise<OutboxEntry | null> {
  return locked(async () => {
    const stored = await load(profileId);
    // Lo posterior de un gasto o pago con un cambio por revisar espera a que se resuelva.
    const next = stored.entries.find(
      (entry) =>
        entry.status === "pending" &&
        !stored.entries.some(
          (other) =>
            other.status === "review" &&
            other.seq < entry.seq &&
            other.tripId === entry.tripId &&
            other.targetId === entry.targetId,
        ),
    );
    if (next === undefined) return null;
    const claimed = { ...next, status: "sending" as const };
    await save(profileId, {
      ...stored,
      entries: stored.entries.map((entry) => (entry === next ? claimed : entry)),
    });
    return claimed;
  });
}

/** Borra la cola de una cuenta del móvil y de la memoria. */
export function clearOutbox(profileId: string): Promise<void> {
  return locked(async () => {
    memory.delete(profileId);
    notify();
    await kvStore.removeItem(outboxKey(profileId));
  });
}

/** Solo tests: olvida lo leído, como si la app se cerrara y se volviera a abrir. */
export function forgetOutboxMemory(): void {
  memory.clear();
  notify();
}

/**
 * Al cerrar la sesión: si la cerró la persona (avisada antes si había cambios sin enviar), la cola
 * se borra; si caducó, se queda guardada hasta que entre la misma cuenta.
 */
export async function outboxCleaner(
  profileId: string,
  reason: "signOut" | "expired",
): Promise<void> {
  if (reason === "signOut") await clearOutbox(profileId);
}

addAccountDataCleaner(outboxCleaner);

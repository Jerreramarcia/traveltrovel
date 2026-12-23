import type { QueryClient } from "@tanstack/react-query";
import type { ApiResult } from "../../../lib/apiResult";
import { sessionStore } from "../../../lib/session";
import { type Travelers, travelersQueryKey } from "../../grupo";
import {
  createExpense,
  createSettlement,
  deleteExpense,
  deleteSettlement,
  type Expense,
  type ExpenseInput,
  type ExpenseUpdateInput,
  type SettlementInput,
  updateExpense,
} from "../api";
import {
  claimNext,
  type OutboxEntry,
  removeOutboxEntry,
  type Review,
  updateOutboxEntries,
  updateOutboxEntry,
} from "./outbox";

// Envío de la cola de cambios de gastos y pagos (spec §2.5): en orden de `seq`, uno a uno. Las
// mismas respuestas se tratan igual con la app en línea (`useExpenses`).

/** Qué hacer con la respuesta de un cambio. */
export type Outcome =
  /** Aceptado. `duplicates`: gastos o pagos que pueden ser el mismo (solo al crear). */
  | { type: "done"; data: unknown; duplicates: string[] }
  /** Sin red o un fallo pasajero del servidor: el cambio espera y la cola se para. */
  | { type: "wait"; status: number }
  /** El servidor no lo aceptó: espera a que la persona decida. */
  | { type: "review"; review: Review };

/** Fallos que no dicen nada del cambio: sin red, sesión, plazo, límite o error del servidor. */
const isTransient = (status: number) =>
  status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;

/**
 * Veces seguidas que un cambio puede fallar por el servidor (5xx, 408) antes de pasar a «Cambios
 * por revisar» como rechazado: un cambio nunca bloquea la cola para siempre. Un 429 no cuenta: es
 * el límite de escrituras, no un fallo del cambio.
 */
export const MAX_TRANSIENT_FAILURES = 5;

export function classify(result: ApiResult<unknown>): Outcome {
  if (result.ok) {
    const duplicates = (result.data as { possibleDuplicateOf?: unknown } | undefined)
      ?.possibleDuplicateOf;
    return {
      type: "done",
      data: result.data,
      duplicates: Array.isArray(duplicates) ? (duplicates as string[]) : [],
    };
  }
  // Sin tipo de cambio para esa divisa o fecha: puede no llegar nunca. La persona decide (p. ej.
  // escribir lo que le cobraron).
  if (result.status === 503 && result.code === "RATES_UNAVAILABLE") {
    return { type: "review", review: { reason: "rejected", status: 503, code: result.code } };
  }
  if (isTransient(result.status)) return { type: "wait", status: result.status };
  const details = result.details ?? {};
  if (result.status === 409 && result.code === "EXPENSE_CHANGED" && "current" in details) {
    return {
      type: "review",
      review: { reason: "changed", current: details["current"] as Expense },
    };
  }
  if (result.status === 410) {
    const deletedBy = details["deletedBy"] as { name?: unknown } | undefined;
    return {
      type: "review",
      review: {
        reason: "deleted",
        deletedBy: typeof deletedBy?.name === "string" ? deletedBy.name : "",
      },
    };
  }
  // 403 (ya no puedes), 404 (el viaje ya no está), 409 ID_CONFLICT y validación (400, 422).
  return {
    type: "review",
    review: { reason: "rejected", status: result.status, code: result.code ?? "" },
  };
}

/** Manda un cambio a la API con el id del cliente y la versión sobre la que se hizo. */
export async function sendEntry(
  entry: Pick<OutboxEntry, "tripId" | "kind" | "targetId" | "payload" | "baseVersion">,
): Promise<ApiResult<unknown>> {
  const { tripId, targetId, baseVersion } = entry;
  const version = baseVersion === undefined ? {} : { baseVersion };
  switch (entry.kind) {
    case "createExpense":
      return await createExpense(tripId, { ...(entry.payload as ExpenseInput), id: targetId });
    case "updateExpense":
      return await updateExpense(tripId, targetId, {
        ...(entry.payload as ExpenseUpdateInput),
        ...version,
      });
    case "deleteExpense":
      return await deleteExpense(tripId, targetId, baseVersion);
    case "recordSettlement":
      return await createSettlement(tripId, {
        ...(entry.payload as SettlementInput),
        id: targetId,
      });
    case "undoSettlement":
      return await deleteSettlement(tripId, targetId);
  }
}

export type SyncOptions = {
  /** Para recargar los gastos y saldos de los viajes con cambios enviados. */
  queryClient?: QueryClient;
  /** Se consulta antes de cada envío: si devuelve false, la cola se para. */
  isActive?: () => boolean;
  /**
   * La cola se paró por el límite de escrituras (429): quien la envía la reanuda pasados
   * `retryAfter` segundos (los de `Retry-After`, si la respuesta los trae).
   */
  onRateLimited?: (retryAfter: number | undefined) => void;
};

/** ¿`current` es lo que pide `input`? (una edición propia que ya llegó). */
function sameAsInput(current: Expense, input: ExpenseInput): boolean {
  const split = (mode: string, parts: string[]) => JSON.stringify([mode, [...parts].sort()]);
  const asked =
    input.split.mode === "equal"
      ? split("equal", input.split.participants)
      : split(
          "exact",
          input.split.shares.map((s) => `${s.participantId}:${String(s.amountMinor)}`),
        );
  const stored =
    current.splitMode === "equal"
      ? split(
          "equal",
          current.shares.map((s) => s.participantId),
        )
      : split(
          "exact",
          current.shares.map((s) => `${s.participantId}:${String(s.amount.amountMinor)}`),
        );
  return (
    current.description === input.description &&
    current.category === input.category &&
    current.amount.amountMinor === input.amount.amountMinor &&
    current.amount.currency === input.amount.currency &&
    Date.parse(current.spentAt) === Date.parse(input.spentAt) &&
    current.paidBy.participantId === input.paidBy &&
    current.stopId === input.stopId &&
    (input.chargedMinor === undefined || current.converted.amountMinor === input.chargedMinor) &&
    stored === asked
  );
}

/** Tu nombre en el viaje (el de los viajeros guardados), o undefined. */
function myNameIn(queryClient: QueryClient | undefined, tripId: string): string | undefined {
  return queryClient
    ?.getQueryData<Travelers>(travelersQueryKey(tripId))
    ?.members.find((member) => member.isMe)?.name;
}

/**
 * Un cambio que ya se mandó sin que llegara la respuesta (`attempted`) y que el servidor ya tiene:
 * una edición cuya versión actual es justo lo que pedía, o un borrado que borraste tú. Su
 * resultado es el de haberse aceptado.
 */
function ownLanded(
  entry: OutboxEntry,
  sent: OutboxEntry,
  outcome: Outcome,
  queryClient: QueryClient | undefined,
): Outcome {
  if (entry.attempted !== true || outcome.type !== "review") return outcome;
  const { review } = outcome;
  if (
    sent.kind === "updateExpense" &&
    review.reason === "changed" &&
    sameAsInput(review.current, sent.payload as ExpenseInput)
  ) {
    return { type: "done", data: review.current, duplicates: [] };
  }
  if (sent.kind === "deleteExpense" && review.reason === "deleted") {
    const me = myNameIn(queryClient, entry.tripId);
    if (me !== undefined && review.deletedBy === me) {
      return { type: "done", data: undefined, duplicates: [] };
    }
  }
  return outcome;
}

/** Envía una entrada ya marcada como `sending`. Devuelve si la cola sigue. */
async function deliver(
  profileId: string,
  entry: OutboxEntry,
  { queryClient, onRateLimited }: SyncOptions,
): Promise<"next" | "stop"> {
  let sent: OutboxEntry = entry;
  let result = await sendEntry(entry);
  // Una creación propia que llegó al servidor sin que llegara su respuesta, y que la persona
  // editó después: el servidor la tiene con lo de antes. Se manda como edición de la versión 1.
  if (
    entry.kind === "createExpense" &&
    entry.attempted === true &&
    !result.ok &&
    result.status === 409 &&
    result.code === "ID_CONFLICT"
  ) {
    sent = { ...entry, kind: "updateExpense", baseVersion: 1 };
    await updateOutboxEntry(profileId, entry.seq, { kind: "updateExpense", baseVersion: 1 });
    result = await sendEntry(sent);
  }
  const outcome = ownLanded(entry, sent, classify(result), queryClient);
  if (outcome.type === "wait") {
    if (outcome.status === 0 || outcome.status === 401) {
      // Sin red (o sin sesión) no cuenta como fallo: espera lo que haga falta.
      await updateOutboxEntry(profileId, entry.seq, {
        status: "pending",
        ...(outcome.status === 0 ? { attempted: true as const } : {}),
      });
      return "stop";
    }
    if (outcome.status === 429) {
      // El límite se aplica antes del caso de uso: no llegó, y no cuenta como fallo.
      await updateOutboxEntry(profileId, entry.seq, { status: "pending" });
      onRateLimited?.(result.ok ? undefined : result.retryAfter);
      return "stop";
    }
    // 408 y 5xx: la petición pudo llegar al caso de uso y hacerse aunque la respuesta sea un error.
    const failures = (entry.failures ?? 0) + 1;
    if (failures >= MAX_TRANSIENT_FAILURES) {
      await updateOutboxEntry(profileId, entry.seq, {
        status: "review",
        attempted: true,
        failures,
        review: {
          reason: "rejected",
          status: outcome.status,
          code: result.ok ? "" : (result.code ?? ""),
        },
      });
      return "next";
    }
    await updateOutboxEntry(profileId, entry.seq, { status: "pending", attempted: true, failures });
    return "stop";
  }
  if (outcome.type === "review") {
    await updateOutboxEntry(profileId, entry.seq, { status: "review", review: outcome.review });
    return "next";
  }
  if (outcome.duplicates.length > 0) {
    await updateOutboxEntry(profileId, entry.seq, {
      status: "review",
      review: { reason: "duplicate", otherIds: outcome.duplicates },
    });
  } else {
    await removeOutboxEntry(profileId, entry.seq);
  }
  // Lo que iba detrás del mismo gasto se hizo sobre lo que acaba de llegar: parte de su versión.
  const version = (outcome.data as { version?: unknown } | undefined)?.version;
  if (
    (sent.kind === "createExpense" || sent.kind === "updateExpense") &&
    typeof version === "number"
  ) {
    await updateOutboxEntries(
      profileId,
      (other) =>
        other.seq > entry.seq &&
        other.tripId === entry.tripId &&
        other.targetId === entry.targetId &&
        other.status !== "review" &&
        other.baseVersion !== undefined,
      () => ({ baseVersion: version }),
    );
  }
  return "next";
}

async function run(profileId: string, options: SyncOptions): Promise<void> {
  const { queryClient, isActive } = options;
  const touched = new Map<string, Set<string>>();
  for (;;) {
    if (isActive?.() === false) break;
    // Nunca se envía la cola de una cuenta con la sesión de otra.
    const session = await sessionStore.load();
    if (session?.user.id !== profileId) break;
    const entry = await claimNext(profileId);
    if (entry === null) break;
    let next: "next" | "stop" | undefined;
    try {
      next = await deliver(profileId, entry, options);
    } finally {
      // Algo falló a mitad (p. ej. el almacén): nunca se queda «enviando». Puede haber llegado.
      if (next === undefined) {
        await updateOutboxEntries(
          profileId,
          (other) => other.seq === entry.seq && other.status === "sending",
          () => ({ status: "pending", attempted: true }),
        ).catch(() => undefined);
      }
    }
    if (next === "stop") break;
    const deleted = touched.get(entry.tripId) ?? new Set<string>();
    if (entry.kind === "deleteExpense") deleted.add(entry.targetId);
    touched.set(entry.tripId, deleted);
  }
  if (queryClient === undefined) return;
  for (const [tripId, deleted] of touched) {
    // El detalle de un gasto borrado no se recarga: daría 404 y pintaría un error.
    await queryClient.invalidateQueries({
      queryKey: ["gastos", tripId],
      predicate: (query) => !deleted.has(String(query.queryKey[3])),
    });
  }
}

const runs = new Map<string, Promise<void>>();

/**
 * Envía la cola de una cuenta: en orden de `seq`, uno a uno. Un fallo de red (estado 0) o pasajero
 * para y deja el resto; un fallo pasajero del servidor (408, 5xx) marca la entrada como enviada
 * (pudo hacerse) y, si se repite `MAX_TRANSIENT_FAILURES` veces, pasa a revisión y deja seguir; un
 * 429 para sin contar como fallo y avisa con `onRateLimited`. 2xx quita la entrada (o la deja por revisar si puede ser
 * repetida); 409 `EXPENSE_CHANGED`, 410, 503 `RATES_UNAVAILABLE` y los rechazos (403, 404, 409
 * `ID_CONFLICT`, validación) quedan por revisar. Dos llamadas seguidas se encadenan: nunca se envía
 * lo mismo dos veces a la vez.
 */
export function syncOutbox(profileId: string, options: SyncOptions = {}): Promise<void> {
  const previous = runs.get(profileId) ?? Promise.resolve();
  const next = previous.then(async () => {
    try {
      await run(profileId, options);
    } catch {
      // El almacén falló: la cola sigue guardada y se reintenta en el siguiente aviso.
    }
  });
  runs.set(profileId, next);
  void next.then(() => {
    if (runs.get(profileId) === next) runs.delete(profileId);
  });
  return next;
}

import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useTravelers } from "../grupo";
import { useSession } from "../identidad";
import { getNetwork, type OfflineTripPrefetch } from "../sinconexion";
import { ApiFailure, uuidv7 } from "../viajes";
import {
  type Balances,
  type Expense,
  type ExpenseInput,
  type ExpenseList,
  type ExpensesSummary,
  getBalances,
  getExpense,
  getExpensesSummary,
  getExpensesList,
  getExpensesText,
  getTripRates,
  remindDebt,
  type ReminderInput,
  type SettlementInput,
  type TripRates,
} from "./api";
import { applyPending, type LocalExpense } from "./offline/applyPending";
import { localBalances, localSummary } from "./offline/localSummary";
import {
  addReview,
  enqueue,
  type NewOutboxEntry,
  type OutboxEntry,
  readOutbox,
} from "./offline/outbox";
import { startSync } from "./offline/resumeSync";
import { classify, sendEntry } from "./offline/syncOutbox";
import { useOutbox, useProfileId } from "./offline/useOutbox";

/** Claves de la caché de los gastos de un viaje. */
export const expensesSummaryKey = (tripId: string) => ["gastos", tripId, "resumen"] as const;
export const expensesListKey = (tripId: string) => ["gastos", tripId, "lista"] as const;
export const expenseKey = (tripId: string, expenseId: string) =>
  ["gastos", tripId, "gasto", expenseId] as const;
export const balancesKey = (tripId: string) => ["gastos", tripId, "saldos"] as const;
export const ratesKey = (tripId: string) => ["gastos", tripId, "tipos"] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/**
 * Invalida el resumen, la lista y los saldos de un viaje: cualquier gasto o pago nuevo, editado o
 * eliminado los cambia a todos.
 */
export async function invalidateTripExpenses(
  queryClient: QueryClient,
  tripId: string,
): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: ["gastos", tripId] });
}

/** Zona IANA del móvil, con la que la API cuenta lo gastado «hoy» (`UTC` si no la da). */
export const deviceTimeZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const summaryQueryFn = (tripId: string) => async (): Promise<ExpensesSummary> =>
  unwrap(await getExpensesSummary(tripId, deviceTimeZone()));
const balancesQueryFn = (tripId: string) => async (): Promise<Balances> =>
  unwrap(await getBalances(tripId));
const listQueryFn = (tripId: string) => async (): Promise<ExpenseList> =>
  unwrap(await getExpensesList(tripId));
const ratesQueryFn = (tripId: string) => async (): Promise<TripRates> =>
  unwrap(await getTripRates(tripId));

/**
 * Sin conexión: el resumen, la lista entera de gastos, los saldos y los tipos de cambio del viaje.
 * Lanza si alguno no llega (los demás se quedan).
 */
export const prefetchExpensesForOffline: OfflineTripPrefetch = async (queryClient, tripId) => {
  const results = await Promise.allSettled([
    queryClient.query({
      queryKey: expensesSummaryKey(tripId),
      queryFn: summaryQueryFn(tripId),
      staleTime: 0,
    }),
    queryClient.query({
      queryKey: expensesListKey(tripId),
      queryFn: listQueryFn(tripId),
      staleTime: 0,
    }),
    queryClient.query({
      queryKey: balancesKey(tripId),
      queryFn: balancesQueryFn(tripId),
      staleTime: 0,
    }),
    queryClient.query({
      queryKey: ratesKey(tripId),
      queryFn: ratesQueryFn(tripId),
      staleTime: 0,
    }),
  ]);
  const failed = results.find((result) => result.status === "rejected");
  if (failed !== undefined) throw failed.reason;
};

/** Cambios del viaje que aún no están en el servidor y cuentan en lo que se ve (no los de revisar). */
export function usePendingChanges(tripId: string): OutboxEntry[] {
  const entries = useOutbox(useProfileId());
  return useMemo(
    () => entries.filter((entry) => entry.tripId === tripId && entry.status !== "review"),
    [entries, tripId],
  );
}

type Local = {
  expenses: LocalExpense[];
  balances: Balances;
  summary: ExpensesSummary;
};

/**
 * Con cambios sin enviar en el viaje: los gastos, los saldos y el resumen recalculados en el móvil
 * sobre lo guardado (la lista entera de gastos, los saldos y los tipos de cambio). Null si no hay
 * cambios o si falta lo guardado (entonces se ve lo último del servidor).
 */
function useLocalExpenses(tripId: string): { pending: OutboxEntry[]; local: Local | null } {
  const { status } = useSession();
  const pending = usePendingChanges(tripId);
  const enabled = status === "signedIn" && pending.length > 0;
  const { data: list } = useQuery({
    queryKey: expensesListKey(tripId),
    enabled,
    queryFn: listQueryFn(tripId),
  });
  const { data: saved } = useQuery({
    queryKey: balancesKey(tripId),
    enabled,
    queryFn: balancesQueryFn(tripId),
  });
  const { data: rates } = useQuery({
    queryKey: ratesKey(tripId),
    enabled,
    queryFn: ratesQueryFn(tripId),
  });
  const { data: travelers } = useTravelers(tripId);
  const local = useMemo(() => {
    if (pending.length === 0 || list === undefined || saved === undefined) return null;
    const me = travelers?.members.find((member) => member.isMe);
    const applied = applyPending(list.expenses, saved.settlements, pending, {
      tripCurrency: saved.currency,
      rates: rates?.currency === saved.currency ? rates.rates : undefined,
      people: saved.people,
      me: me === undefined ? undefined : { participantId: me.participantId, name: me.name },
    });
    const balances = localBalances(applied.expenses, applied.settlements, saved, me?.participantId);
    const summary = localSummary(applied.expenses, balances, { meId: me?.participantId });
    return { expenses: applied.expenses, balances, summary };
  }, [pending, list, saved, rates, travelers]);
  return { pending, local };
}

/**
 * Resumen de Gastos. Con cambios sin enviar, el recalculado en el móvil; `pendingCount` dice
 * cuántos (la marca «Provisional»).
 */
export function useExpensesSummary(tripId: string) {
  const { status } = useSession();
  const query = useQuery({
    queryKey: expensesSummaryKey(tripId),
    enabled: status === "signedIn",
    queryFn: summaryQueryFn(tripId),
  });
  const { pending, local } = useLocalExpenses(tripId);
  return { ...query, data: local?.summary ?? query.data, pendingCount: pending.length };
}

/** Saldos del viaje. Con cambios sin enviar, provisionales (ver `useExpensesSummary`). */
export function useBalances(tripId: string) {
  const { status } = useSession();
  const query = useQuery({
    queryKey: balancesKey(tripId),
    enabled: status === "signedIn",
    queryFn: balancesQueryFn(tripId),
  });
  const { pending, local } = useLocalExpenses(tripId);
  return { ...query, data: local?.balances ?? query.data, pendingCount: pending.length };
}

/** Lo último guardado de los gastos y de los pagos de un viaje (sin los cambios sin enviar). */
export function useSavedExpenseData(tripId: string) {
  const { status } = useSession();
  const enabled = status === "signedIn";
  const list = useQuery({
    queryKey: expensesListKey(tripId),
    enabled,
    queryFn: listQueryFn(tripId),
  });
  const balances = useQuery({
    queryKey: balancesKey(tripId),
    enabled,
    queryFn: balancesQueryFn(tripId),
  });
  return { expenses: list.data?.expenses, settlements: balances.data?.settlements };
}

/**
 * Un gasto. Con cambios sin enviar sobre él, el calculado en el móvil; si no se cargó nunca su
 * detalle, el de la lista guardada (sin red se puede abrir igual).
 */
export function useExpense(tripId: string, expenseId: string) {
  const { status } = useSession();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: expenseKey(tripId, expenseId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<Expense> => unwrap(await getExpense(tripId, expenseId)),
  });
  const { pending, local } = useLocalExpenses(tripId);
  const changed = pending.some((entry) => entry.targetId === expenseId)
    ? local?.expenses.find((expense) => expense.id === expenseId)
    : undefined;
  const saved =
    query.data === undefined
      ? queryClient
          .getQueryData<ExpenseList>(expensesListKey(tripId))
          ?.expenses.find((expense) => expense.id === expenseId)
      : undefined;
  return { ...query, data: changed ?? query.data ?? saved };
}

/**
 * Resultado de un cambio de gastos o pagos: enviado (`queued: false`), guardado en la cola para
 * enviarlo al volver la red (`queued: true`) o no aceptado (el error de la API).
 */
export type ChangeResult =
  { ok: true; queued: boolean } | { ok: false; status: number; code?: string };

/**
 * Sin respuesta (estado 0), 408 o 5xx: la petición pudo llegar al caso de uso y hacerse. 429 no: el
 * límite se aplica antes.
 */
const mayHaveLanded = (status: number) => status === 0 || status === 408 || status >= 500;

/**
 * Hace un cambio de gastos o pagos. Sin red, o con cambios anteriores aún en la cola (tienen que
 * llegar antes), va a la cola. Con red se envía con el id y la versión, y la respuesta se trata
 * como al sincronizar: si la red cae (estado 0) o el servidor falla (408, 5xx) va a la cola como
 * enviado; un repetido, un gasto que otra
 * persona cambió o borró quedan en «Cambios por revisar»; un rechazo vuelve como error.
 */
function useChange(tripId: string) {
  const queryClient = useQueryClient();
  const profileId = useProfileId();
  return useCallback(
    async (entry: NewOutboxEntry): Promise<ChangeResult> => {
      if (profileId === null) return { ok: false, status: 401 };
      const waiting = (await readOutbox(profileId)).some((other) => other.status !== "review");
      if (!getNetwork().online || waiting) {
        await enqueue(profileId, entry);
        if (getNetwork().online) startSync(profileId, queryClient);
        return { ok: true, queued: true };
      }
      const result = await sendEntry(entry);
      // Borrar algo que otra persona ya borró: queda borrado, que es lo que se quería.
      const alreadyGone = entry.kind === "deleteExpense" && !result.ok && result.status === 410;
      const outcome = alreadyGone ? classify({ ok: true, data: undefined }) : classify(result);
      if (outcome.type === "wait" && mayHaveLanded(outcome.status)) {
        // Puede haber llegado: si al reenviarla choca su id, se reenvía como edición.
        await enqueue(profileId, { ...entry, attempted: true });
        // Con red, no se espera a que vuelva: se lanza la sincronización (reenvía el mismo cambio).
        if (getNetwork().online) startSync(profileId, queryClient);
        return { ok: true, queued: true };
      }
      if (outcome.type === "done") {
        await queryClient.invalidateQueries({
          queryKey: ["gastos", tripId],
          // El detalle de un gasto borrado no se recarga: daría 404 y pintaría un error. Quien lo
          // borra lo quita de la caché al salir.
          predicate: (query) =>
            entry.kind !== "deleteExpense" || query.queryKey[3] !== entry.targetId,
        });
        if (outcome.duplicates.length > 0) {
          await addReview(profileId, entry, { reason: "duplicate", otherIds: outcome.duplicates });
        }
        return { ok: true, queued: false };
      }
      if (outcome.type === "review" && outcome.review.reason !== "rejected") {
        await addReview(profileId, entry, outcome.review);
      }
      return result.ok
        ? { ok: true, queued: false }
        : {
            ok: false,
            status: result.status,
            ...(result.code === undefined ? {} : { code: result.code }),
          };
    },
    [queryClient, profileId, tripId],
  );
}

/**
 * Apunta un gasto con un id nuevo del móvil, uno por formulario montado: volver a pulsar tras un
 * error manda el mismo id (reenviarlo no lo duplica).
 */
export function useCreateExpense(tripId: string) {
  const change = useChange(tripId);
  const [id] = useState(uuidv7);
  return useCallback(
    async (body: ExpenseInput) =>
      await change({ tripId, kind: "createExpense", targetId: body.id ?? id, payload: body }),
    [change, tripId, id],
  );
}

/** Edita un gasto sobre la versión que se veía (`baseVersion`). */
export function useUpdateExpense(tripId: string, expenseId: string, baseVersion: number) {
  const change = useChange(tripId);
  return useCallback(
    async (body: ExpenseInput) =>
      await change({
        tripId,
        kind: "updateExpense",
        targetId: expenseId,
        payload: body,
        baseVersion,
      }),
    [change, tripId, expenseId, baseVersion],
  );
}

/** Elimina un gasto sobre la versión que se veía (`baseVersion`). */
export function useDeleteExpense(tripId: string, expenseId: string, baseVersion: number) {
  const change = useChange(tripId);
  return useCallback(
    async () => await change({ tripId, kind: "deleteExpense", targetId: expenseId, baseVersion }),
    [change, tripId, expenseId, baseVersion],
  );
}

/**
 * Registra un pago con un id nuevo del móvil (uno por formulario montado, como al apuntar un gasto)
 * y la hora en que se registró.
 */
export function useCreateSettlement(tripId: string) {
  const change = useChange(tripId);
  const [id] = useState(uuidv7);
  return useCallback(
    async (body: Omit<SettlementInput, "id" | "recordedAt">) =>
      await change({
        tripId,
        kind: "recordSettlement",
        targetId: id,
        payload: { ...body, recordedAt: new Date().toISOString() },
      }),
    [change, tripId, id],
  );
}

export function useDeleteSettlement(tripId: string) {
  const change = useChange(tripId);
  return useCallback(
    async (settlementId: string) =>
      await change({ tripId, kind: "undoSettlement", targetId: settlementId }),
    [change, tripId],
  );
}

/** Recordar no cambia ningún saldo: no invalida nada. */
export function useRemindDebt(tripId: string) {
  return useCallback(async (body: ReminderInput) => await remindDebt(tripId, body), [tripId]);
}

/** Texto del resumen para compartir (se pide al pulsar «Exportar», no se guarda). */
export function useExpensesText(tripId: string) {
  return useCallback(async () => await getExpensesText(tripId), [tripId]);
}

import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { ApiResult } from "../../../lib/apiResult";
import { useToast } from "../../../lib/toast";
import { useSession } from "../../identidad";
import { unwrapPlan } from "../hooks";
import {
  type Draft,
  type DraftUpdate,
  getDraft,
  getDraftBudget,
  listMyPlans,
  type MyPlan,
  putDraft,
  reloadDraft,
} from "./api";
import {
  fingerprint,
  pendingOf,
  putDraftCopy,
  readDraftCopy,
  removeDraftCopy,
  updateOf,
} from "./draftCopy";

const myPlansKey = (owner: string) => ["planes", owner, "mios"] as const;
const draftKey = (owner: string, planId: string) => ["planes", owner, "borrador", planId] as const;

/** Un guardado que no ha ido bien, con lo que se mandó (`sent`, si se llegó a mandar). */
export type SaveFailure = Extract<ApiResult<Draft>, { ok: false }> & { sent?: DraftUpdate };
export type SaveResult = Extract<ApiResult<Draft>, { ok: true }> | SaveFailure;

/**
 * Con estos el servidor no lo va a aceptar tampoco después: no se guarda la copia. El 412 es que
 * otro dispositivo guardó después: se recarga el borrador del servidor.
 */
export const REJECTED = new Set([400, 403, 404, 409, 412, 422]);

// El último borrador que el servidor ha confirmado, por plan: la copia del móvil sale de él.
const confirmed = new WeakMap<QueryClient, Map<string, string>>();

function confirm(client: QueryClient, draft: Draft) {
  const byPlan = confirmed.get(client) ?? new Map<string, string>();
  confirmed.set(client, byPlan);
  byPlan.set(draft.planId, fingerprint(updateOf(draft)));
}

/** La copia y el borrador de la caché, juntos: lo que hay sin guardar (`pending`). */
async function readPending(client: QueryClient, owner: string, inCache: Draft) {
  const copy = await readDraftCopy(owner, inCache.planId);
  const cache = fingerprint(updateOf(inCache));
  const server = confirmed.get(client)?.get(inCache.planId) ?? cache;
  const valid = copy !== null && (copy.base === server || fingerprint(copy.next) === cache);
  return { base: valid ? copy.base : server, pending: valid ? copy.next : null };
}

/** Lo que se mandaría: la caché, con lo pendiente y lo que cambia. */
function compose(inCache: Draft, pending: DraftUpdate | null, patch: DraftPatch): DraftUpdate {
  const current: Draft = { ...inCache, ...pending };
  const next: DraftUpdate = {
    ...updateOf(current),
    // `updateOf` solo lleva la insignia pedida; quitarla se manda, o el servidor conservaría la que
    // tenía (si no llega, la deja como estaba).
    ...(current.badgeRequested === false && inCache.badgeRequested === true
      ? { badgeRequested: false }
      : {}),
    ...(typeof patch === "function" ? patch(current) : patch),
  };
  // Las fotos de una parada que se ha quitado no tienen dónde ir.
  const stops = new Set(next.itinerary.flatMap((day) => day.stops.map((stop) => stop.id)));
  next.selection = next.selection.filter((item) => stops.has(item.stopId));
  return next;
}

/** Las veces que se ha recargado el borrador porque otro dispositivo guardó después (412). */
const reloadsKey = (owner: string, planId: string) =>
  ["planes", owner, "recargas", planId] as const;

/** El último guardado del borrador no llegó. */
const unsavedKey = (owner: string, planId: string) =>
  ["planes", owner, "sinGuardar", planId] as const;

/** Lo que cambia, o cómo sacarlo del borrador que haya cuando le toque. */
type DraftPatch = Partial<DraftUpdate> | ((current: Draft) => Partial<DraftUpdate>);

// Los cambios de un borrador van de uno en uno: cada PUT lleva el borrador entero y, si dos se
// cruzaran, el segundo devolvería al servidor lo que el primero acababa de cambiar.
const queues = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

function inTurn<T>(client: QueryClient, planId: string, task: () => Promise<T>): Promise<T> {
  const byPlan = queues.get(client) ?? new Map<string, Promise<unknown>>();
  queues.set(client, byPlan);
  const run = (byPlan.get(planId) ?? Promise.resolve()).then(task);
  byPlan.set(
    planId,
    run.catch(() => undefined),
  );
  return run;
}

function useOwner() {
  const { status, session } = useSession();
  return { ready: status === "signedIn", owner: session?.user.id ?? "guest" };
}

/** Mis planes, con su estado. */
export function useMyPlans() {
  const { ready, owner } = useOwner();
  return useQuery({
    queryKey: myPlansKey(owner),
    enabled: ready,
    queryFn: async () => unwrapPlan(await listMyPlans()).plans,
  });
}

/** El gasto real por persona y día del viaje del plan (`null` si no se sabe). */
export function useDraftBudget(planId: string) {
  const { ready, owner } = useOwner();
  return useQuery({
    queryKey: ["planes", owner, "presupuesto", planId] as const,
    enabled: ready,
    queryFn: async () => unwrapPlan(await getDraftBudget(planId)).perPersonPerDayEur,
  });
}

/** Vuelve a pedir «Mis planes»: su estado ha cambiado. */
export function useRefreshMyPlans() {
  const { owner } = useOwner();
  const queryClient = useQueryClient();
  return useCallback(
    () => void queryClient.invalidateQueries({ queryKey: myPlansKey(owner) }),
    [owner, queryClient],
  );
}

/** Deja en la caché un borrador que acaba de devolver la API y da por vieja «Mis planes». */
export function useStoreDraft() {
  const { owner } = useOwner();
  const queryClient = useQueryClient();
  return useCallback(
    (draft: Draft) => {
      confirm(queryClient, draft);
      queryClient.setQueryData(draftKey(owner, draft.planId), draft);
      void queryClient.invalidateQueries({ queryKey: myPlansKey(owner) });
    },
    [owner, queryClient],
  );
}

/**
 * Cuántas veces se ha recargado el borrador por un 412: las pantallas se vuelven a montar con lo
 * recargado (su estado sale del borrador al abrirse).
 */
export function useDraftReloads(planId: string): number {
  const { owner } = useOwner();
  return useQuery({
    queryKey: reloadsKey(owner, planId),
    queryFn: () => 0,
    enabled: false,
    initialData: 0,
  }).data;
}

export function useUnsaved(planId: string): boolean {
  const { owner } = useOwner();
  return useQuery({
    queryKey: unsavedKey(owner, planId),
    queryFn: () => false,
    enabled: false,
    initialData: false,
  }).data;
}

/**
 * Cómo se guarda un borrador. `save` manda al servidor el borrador que hay en la caché con lo que
 * cambia (`patch`): así cada paso solo dice lo suyo y no pisa lo de los demás. Espera su turno, y
 * el borrador se monta entonces, con lo que dejó el anterior. Antes de mandarlo deja una copia en
 * el móvil; lo que no llegó va con el siguiente. `reload` va en la misma cola.
 */
export function useDraftSave(planId: string) {
  const { owner } = useOwner();
  const queryClient = useQueryClient();
  const store = useStoreDraft();
  const toast = useToast();
  const { t } = useTranslation();
  const cached = useCallback(
    () => queryClient.getQueryData<Draft>(draftKey(owner, planId)),
    [queryClient, owner, planId],
  );
  // Las escrituras de la copia, de una en una, aparte de la cola de los `PUT`.
  const inCopy = useCallback(
    <T>(task: () => Promise<T>) => inTurn(queryClient, `copia:${planId}`, task),
    [queryClient, planId],
  );
  /** Deja en el móvil lo que hay en pantalla, sin mandarlo. */
  const keep = useCallback(
    (patch: DraftPatch) =>
      inCopy(async () => {
        const inCache = cached();
        if (inCache === undefined) return;
        const { base, pending } = await readPending(queryClient, owner, inCache);
        const next = compose(inCache, pending, patch);
        if (fingerprint(next) === base) await removeDraftCopy(owner, planId);
        else await putDraftCopy(owner, planId, { base, next });
      }),
    [cached, inCopy, owner, planId, queryClient],
  );
  const unsaved = useCallback(
    () => queryClient.getQueryData<boolean>(unsavedKey(owner, planId)) === true,
    [queryClient, owner, planId],
  );
  const save = useCallback(
    (patch: DraftPatch, { onlyIfChanged = false } = {}): Promise<SaveResult> =>
      inTurn(queryClient, planId, async () => {
        const sent = await inCopy(async () => {
          const inCache = cached();
          if (inCache === undefined) return null;
          const { base, pending } = await readPending(queryClient, owner, inCache);
          const next = compose(inCache, pending, patch);
          // El autoguardado no manda lo que el servidor ya tiene.
          if (onlyIfChanged && !unsaved() && fingerprint(next) === base) {
            await removeDraftCopy(owner, planId);
            return { inCache, next: null };
          }
          await putDraftCopy(owner, planId, { base, next });
          return { inCache, next };
        });
        if (sent === null) return { ok: false, status: 0 };
        const { next } = sent;
        if (next === null) return { ok: true, status: 200, data: sent.inCache };
        const result = await putDraft(planId, next, sent.inCache.updatedAt);
        if (!result.ok && result.status === 412) {
          // Otro dispositivo guardó después: lo suyo es lo último. Se recarga y se avisa.
          queryClient.setQueryData(unsavedKey(owner, planId), false);
          const fresh = await getDraft(planId);
          await inCopy(() => removeDraftCopy(owner, planId));
          if (fresh.ok) {
            store(fresh.data);
            queryClient.setQueryData<number>(reloadsKey(owner, planId), (n = 0) => n + 1);
          }
          toast.show({ message: t("planes.publish.errors.changedElsewhere") });
          return { ...result, sent: next };
        }
        queryClient.setQueryData(unsavedKey(owner, planId), !result.ok);
        return inCopy(async (): Promise<SaveResult> => {
          // Lo escrito mientras viajaba el `PUT`.
          const copy = await readDraftCopy(owner, planId);
          const newer =
            copy !== null && fingerprint(copy.next) !== fingerprint(next) ? copy.next : null;
          if (result.ok) {
            store(result.data);
            if (newer === null) await removeDraftCopy(owner, planId);
            else {
              const base = fingerprint(updateOf(result.data));
              await putDraftCopy(owner, planId, { base, next: newer });
            }
            return result;
          }
          if (REJECTED.has(result.status)) await removeDraftCopy(owner, planId);
          else {
            // Lo que no ha llegado se ve al volver a entrar en un paso, y va con lo siguiente.
            queryClient.setQueryData<Draft>(
              draftKey(owner, planId),
              (draft) => draft && { ...draft, ...(newer ?? next) },
            );
          }
          return { ...result, sent: next };
        });
      }),
    [cached, inCopy, owner, planId, queryClient, store, t, toast, unsaved],
  );
  const reload = useCallback(
    () =>
      inTurn(queryClient, planId, async () => {
        const result = await reloadDraft(planId);
        if (result.ok) {
          await removeDraftCopy(owner, planId);
          store(result.data);
        }
        return result;
      }),
    [owner, planId, queryClient, store],
  );
  return { save, keep, reload, cached, unsaved };
}

/**
 * El borrador de un plan y cómo guardarlo. Si en el móvil quedó una copia más nueva que la del
 * servidor, se abre la copia y se manda.
 */
export function useDraft(planId: string) {
  const { ready, owner } = useOwner();
  const queryClient = useQueryClient();
  const tools = useDraftSave(planId);
  const query = useQuery({
    queryKey: draftKey(owner, planId),
    enabled: ready,
    queryFn: () =>
      inTurn(queryClient, planId, async (): Promise<Draft> => {
        const server = unwrapPlan(await getDraft(planId));
        confirm(queryClient, server);
        const pending = pendingOf(await readDraftCopy(owner, planId), server);
        if (pending === null || fingerprint(pending) === fingerprint(updateOf(server))) {
          await removeDraftCopy(owner, planId);
          return server;
        }
        const result = await putDraft(planId, pending, server.updatedAt);
        queryClient.setQueryData(unsavedKey(owner, planId), !result.ok);
        if (result.ok || REJECTED.has(result.status)) {
          await removeDraftCopy(owner, planId);
          if (!result.ok) return server;
          confirm(queryClient, result.data);
          return result.data;
        }
        return { ...server, ...pending };
      }),
  });
  /** Apunta en la caché una copia difuminada recién subida, sin esperar a guardar el borrador. */
  const noteBlurredCopy = useCallback(
    (copy: NonNullable<Draft["blurredCopies"]>[number]) => {
      queryClient.setQueryData<Draft>(
        draftKey(owner, planId),
        (draft) => draft && { ...draft, blurredCopies: [...(draft.blurredCopies ?? []), copy] },
      );
    },
    [queryClient, owner, planId],
  );
  return { query, ...tools, noteBlurredCopy };
}

/** En revisión (o su versión siguiente): no hay nada que editar hasta que se resuelva. */
export const isLocked = (plan: MyPlan) =>
  plan.draftStep === null && (plan.publishedVersion === null || plan.hasDraftVersion);

/** El plan en revisión que ya salió del viaje, o `null`. */
export function usePlanInReview(tripId: string): string | null {
  const plans = useMyPlans();
  return plans.data?.find((plan) => plan.sourceTripId === tripId && isLocked(plan))?.id ?? null;
}

import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { ApiResult } from "../../../lib/apiResult";
import { useSession } from "../../identidad";
import { unwrapPlan } from "../hooks";
import {
  type Draft,
  type DraftUpdate,
  getDraft,
  getDraftBudget,
  listMyPlans,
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

/** Con estos el servidor no lo va a aceptar tampoco después: no se guarda la copia. */
const REJECTED = new Set([400, 403, 404, 409, 422]);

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
      queryClient.setQueryData(draftKey(owner, draft.planId), draft);
      void queryClient.invalidateQueries({ queryKey: myPlansKey(owner) });
    },
    [owner, queryClient],
  );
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
  const cached = useCallback(
    () => queryClient.getQueryData<Draft>(draftKey(owner, planId)),
    [queryClient, owner, planId],
  );
  const save = useCallback(
    (patch: DraftPatch): Promise<SaveResult> =>
      inTurn(queryClient, planId, async () => {
        const inCache = cached();
        if (inCache === undefined) return { ok: false, status: 0 };
        const copy = await readDraftCopy(owner, planId);
        const pending = pendingOf(copy, inCache);
        const current: Draft = { ...inCache, ...pending };
        const next: DraftUpdate = {
          ...updateOf(current),
          ...(typeof patch === "function" ? patch(current) : patch),
        };
        // Las fotos de una parada que se ha quitado no tienen dónde ir.
        const stops = new Set(next.itinerary.flatMap((day) => day.stops.map((stop) => stop.id)));
        next.selection = next.selection.filter((item) => stops.has(item.stopId));
        const previous = pending === null ? null : copy;
        const base = previous?.base ?? fingerprint(updateOf(inCache));
        await putDraftCopy(owner, planId, { base, next });
        const result = await putDraft(planId, next);
        queryClient.setQueryData(unsavedKey(owner, planId), !result.ok);
        if (!result.ok) {
          if (REJECTED.has(result.status)) {
            if (previous === null) await removeDraftCopy(owner, planId);
            else await putDraftCopy(owner, planId, previous);
          }
          return { ...result, sent: next };
        }
        await removeDraftCopy(owner, planId);
        store(result.data);
        return result;
      }),
    [cached, owner, planId, queryClient, store],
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
  return { save, reload, cached };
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
        const pending = pendingOf(await readDraftCopy(owner, planId), server);
        if (pending === null || fingerprint(pending) === fingerprint(updateOf(server))) {
          await removeDraftCopy(owner, planId);
          return server;
        }
        const result = await putDraft(planId, pending);
        queryClient.setQueryData(unsavedKey(owner, planId), !result.ok);
        if (result.ok || REJECTED.has(result.status)) {
          await removeDraftCopy(owner, planId);
          return result.ok ? result.data : server;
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

/**
 * Al salir de un paso (volver atrás, también con el gesto), guarda lo que se haya cambiado.
 * `pending` devuelve lo que falta por guardar, o `null`.
 */
export function useSaveOnLeave(
  pending: () => Partial<DraftUpdate> | null,
  save: (patch: Partial<DraftUpdate>) => Promise<unknown>,
) {
  const latest = useRef({ pending, save });
  useEffect(() => {
    latest.current = { pending, save };
  });
  useEffect(
    () => () => {
      const patch = latest.current.pending();
      if (patch !== null) void latest.current.save(patch);
    },
    [],
  );
}

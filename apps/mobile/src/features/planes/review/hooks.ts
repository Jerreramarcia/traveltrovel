import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { ApiResult } from "../../../lib/apiResult";
import { useSession } from "../../identidad";
import { ApiFailure } from "../../viajes";
import { unwrapPlan } from "../hooks";
import type { MyPlan } from "../publish/api";
import {
  type ApproveInput,
  approvePlan,
  featurePlan,
  getReviewPlan,
  listReviewQueue,
  rejectPlan,
  type RejectInput,
} from "./api";

// «¿Reviso?» va fuera de la raíz `planes`: invalidar los planes no vuelve a preguntarlo.
export const REVIEWER_ROOT = "revisor";
export const reviewQueueKey = (owner: string) => ["planes", owner, "revision", "cola"] as const;
export const reviewPlanKey = (owner: string, planId: string) =>
  ["planes", owner, "revision", "plan", planId] as const;

function useOwner() {
  const { status, session } = useSession();
  return { signedIn: status === "signedIn", owner: session?.user.id ?? "guest" };
}

/**
 * ¿Es una cuenta revisora? Se sabe porque la cola no responde 404. Se pregunta una vez por sesión
 * (`PlansCacheReset` lo olvida al salir o cambiar de cuenta). Un fallo que no sea 404 no decide
 * nada: se vuelve a preguntar al abrir otra pantalla.
 */
export function useIsReviewer(): boolean {
  const { signedIn, owner } = useOwner();
  const query = useQuery({
    queryKey: [REVIEWER_ROOT, owner],
    enabled: signedIn,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async () => {
      const result = await listReviewQueue();
      if (result.ok) return true;
      if (result.status === 404) return false;
      throw new ApiFailure(result);
    },
  });
  return signedIn && query.data === true;
}

export function useReviewQueue() {
  const { signedIn, owner } = useOwner();
  return useQuery({
    queryKey: reviewQueueKey(owner),
    enabled: signedIn,
    queryFn: async () => unwrapPlan(await listReviewQueue()).plans,
  });
}

export function useReviewPlan(planId: string) {
  const { signedIn, owner } = useOwner();
  return useQuery({
    queryKey: reviewPlanKey(owner, planId),
    enabled: signedIn,
    // Lo decidido no vuelve a enseñarse desde la memoria.
    gcTime: 0,
    queryFn: async () => unwrapPlan(await getReviewPlan(planId)),
  });
}

/**
 * Aprobar, rechazar y destacar. Mientras una está en marcha no se lanza otra; `failed` es el estado
 * del último fallo (0 sin conexión). Al decidir, el plan sale de la cola y se vuelven a pedir las
 * listas y fichas que pueden haber cambiado.
 */
export function useReviewActions(planId: string) {
  const { owner } = useOwner();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<number | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["planes", owner],
      // La ficha de revisión de lo que se acaba de decidir ya da 404: no se vuelve a pedir.
      predicate: (query) => !(query.queryKey[3] === "plan" && query.queryKey[4] === planId),
    });

  const run = async <T>(action: () => Promise<ApiResult<T>>, decided: boolean) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setFailed(null);
    const result = await action();
    if (result.ok) {
      if (decided) {
        queryClient.setQueryData<MyPlan[]>(reviewQueueKey(owner), (queue) =>
          queue?.filter((plan) => plan.id !== planId),
        );
      }
      void refresh();
    } else {
      setFailed(result.status);
      // Ya no está como se ve: otra decisión llegó antes.
      if (result.status === 404 || result.status === 409) {
        void queryClient.invalidateQueries({ queryKey: reviewQueueKey(owner) });
      }
    }
    running.current = false;
    setBusy(false);
    return result.ok;
  };

  return {
    busy,
    failed,
    approve: (input?: ApproveInput) => run(() => approvePlan(planId, input), true),
    reject: (input: RejectInput) => run(() => rejectPlan(planId, input), true),
    feature: (featured: boolean) => run(() => featurePlan(planId, featured), false),
  };
}

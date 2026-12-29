import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { ApiFailure } from "../viajes";
import { getPlan, getUseOptions, listPlans, type PlanList, type PlanQuery } from "./api";

/**
 * Los planes son públicos, pero con sesión la API añade `saved`: la clave lleva a quién se piden
 * (el perfil o «guest») para no mezclar lo de una cuenta con lo de otra.
 */
export const plansKey = (owner: string, query: PlanQuery) =>
  ["planes", owner, "lista", query] as const;
export const planKey = (owner: string, planId: string) =>
  ["planes", owner, "plan", planId] as const;

/** El dato de un resultado, o lanza `ApiFailure` con su estado. */
export function unwrapPlan<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

function useOwner() {
  const { status, session } = useSession();
  return { ready: status !== "loading", owner: session?.user.id ?? "guest" };
}

/** Planes publicados que cumplen `query`, todas las páginas pedidas juntas. */
export function usePlans(query: PlanQuery) {
  const { ready, owner } = useOwner();
  const result = useInfiniteQuery({
    queryKey: plansKey(owner, query),
    enabled: ready,
    // Al cambiar la consulta se sigue viendo la anterior hasta que llega la nueva.
    placeholderData: keepPreviousData,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<PlanList> =>
      unwrapPlan(await listPlans(query, pageParam)),
    getNextPageParam: (last) => last.nextCursor,
  });
  const plans = result.data?.pages.flatMap((page) => page.plans);
  return { ...result, plans };
}

/** La ficha de un plan publicado. */
export function usePlan(planId: string, enabled = true) {
  const { ready, owner } = useOwner();
  return useQuery({
    queryKey: planKey(owner, planId),
    enabled: ready && enabled,
    queryFn: async () => unwrapPlan(await getPlan(planId)),
  });
}

/**
 * Los viajes donde meter el plan. Se piden cada vez (`staleTime` y `gcTime` a 0): dependen de los
 * días y paradas que tengan los viajes en ese momento.
 */
export function useUseOptions(planId: string) {
  const { status, session } = useSession();
  return useQuery({
    queryKey: ["planes", session?.user.id ?? "guest", "usar", planId] as const,
    enabled: status === "signedIn",
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => unwrapPlan(await getUseOptions(planId)),
  });
}

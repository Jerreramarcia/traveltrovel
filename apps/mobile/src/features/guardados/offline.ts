import type { QueryClient } from "@tanstack/react-query";
import { fileCache, type OfflineAccountPrefetch } from "../sinconexion";
import { forgetPlanFiles, planKey, prefetchPlanForOffline, type PlanDetail } from "../planes";
import {
  fetchLists,
  fetchSavedPlaces,
  fetchSavedPlans,
  listsKey,
  savedPlacesKey,
  savedPlansKey,
} from "./hooks";

/**
 * Sin conexión: lo guardado de la cuenta (planes, lugares y listas) y, de cada plan guardado, su
 * ficha entera y, con wifi, sus miniaturas en el móvil. Si un plan ya no está guardado (se quitó
 * desde otro móvil), su ficha deja de contar como guardada y sus miniaturas se borran. Un plan
 * guardado sigue al plan: la versión nueva que se apruebe llega en la siguiente descarga.
 */
export const prefetchSavedForOffline: OfflineAccountPrefetch = async (
  queryClient,
  { profileId, wifi },
) => {
  const [plans] = await Promise.allSettled([
    queryClient.query({
      queryKey: savedPlansKey(profileId),
      queryFn: fetchSavedPlans,
      staleTime: 0,
    }),
    queryClient.query({
      queryKey: savedPlacesKey(profileId),
      queryFn: fetchSavedPlaces,
      staleTime: 0,
    }),
    queryClient.query({ queryKey: listsKey(profileId), queryFn: fetchLists, staleTime: 0 }),
  ]);
  if (plans.status !== "fulfilled") return;
  const keep = new Set(plans.value.map((plan) => plan.id));
  forgetUnsaved(queryClient, profileId, keep);
  for (const plan of plans.value) {
    await prefetchPlanForOffline(queryClient, plan.id, { profileId, wifi });
  }
};

function forgetUnsaved(queryClient: QueryClient, profileId: string, keep: ReadonlySet<string>) {
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: ["planes", profileId, "plan"] })) {
    const id = query.queryKey[3];
    if (typeof id === "string" && !keep.has(id)) {
      queryClient.setQueryData<PlanDetail>(planKey(profileId, id), (plan) =>
        plan === undefined ? plan : { ...plan, saved: false },
      );
    }
  }
  for (const id of fileCache.planIds(profileId)) {
    if (!keep.has(id)) forgetPlanFiles(profileId, id);
  }
}

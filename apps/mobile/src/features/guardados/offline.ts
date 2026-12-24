import type { QueryClient } from "@tanstack/react-query";
import { fileCache, type OfflineAccountPrefetch } from "../sinconexion";
import {
  forgetPlanFiles,
  MAX_SAVED_PLANS_PREFETCH,
  planKey,
  prefetchPlanForOffline,
  type PlanDetail,
} from "../planes";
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
  { profileId, wifi, isActive },
) => {
  // Nada se escribe en la caché de la cuenta si entretanto se cambió de cuenta.
  const load = async <T>(key: readonly unknown[], fetcher: () => Promise<T>): Promise<T> => {
    const data = await fetcher();
    if (!isActive()) throw new Error("inactive");
    queryClient.setQueryData(key, data);
    return data;
  };
  const [plans] = await Promise.allSettled([
    load(savedPlansKey(profileId), fetchSavedPlans),
    load(savedPlacesKey(profileId), fetchSavedPlaces),
    load(listsKey(profileId), fetchLists),
  ]);
  if (plans.status !== "fulfilled" || !isActive()) return;
  const keep = new Set(plans.value.map((plan) => plan.id));
  forgetUnsaved(queryClient, profileId, keep);
  // La lista llega con el último guardado primero: solo los más recientes.
  for (const plan of plans.value.slice(0, MAX_SAVED_PLANS_PREFETCH)) {
    if (!isActive()) return;
    await prefetchPlanForOffline(queryClient, plan.id, { profileId, wifi, isActive });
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

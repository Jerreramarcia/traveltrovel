import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ApiResult } from "../../lib/apiResult";
import { COMUNIDAD_ROOT, publicListKey } from "../comunidad";
import { useSession } from "../identidad";
import {
  forgetPlanFiles,
  planKey,
  prefetchPlanForOffline,
  type PlanDetail,
  type PlanSummary,
} from "../planes";
import { getNetwork } from "../sinconexion";
import { ApiFailure } from "../viajes";
import {
  addListItem,
  createSavedList,
  deleteSavedList,
  deleteSavedPlace,
  getSavedList,
  listSavedLists,
  listSavedPlaces,
  listSavedPlans,
  type ListInput,
  removeListItem,
  type SavedList,
  type SavedListSummary,
  type SavedPlace,
  savePlace,
  savePlan,
  unsavePlan,
  updateSavedList,
} from "./api";

// Lo guardado de una cuenta. Las claves llevan la cuenta (`["guardados", cuenta, …]`) para no mezclar
// lo de una con lo de otra, y se guardan en el móvil con el resto de la caché de la cuenta.

export const savedPlansKey = (owner: string) => ["guardados", owner, "planes"] as const;
export const savedPlacesKey = (owner: string) => ["guardados", owner, "lugares"] as const;
export const listsKey = (owner: string) => ["guardados", owner, "listas"] as const;
export const listKey = (owner: string, listId: string) =>
  ["guardados", owner, "lista", listId] as const;

export function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/** Los planes guardados, como en las fichas de Descubrir. */
export const fetchSavedPlans = async (): Promise<PlanSummary[]> =>
  unwrap(await listSavedPlans()).plans;
export const fetchSavedPlaces = async (): Promise<SavedPlace[]> =>
  unwrap(await listSavedPlaces()).places;
export const fetchLists = async (): Promise<SavedListSummary[]> =>
  unwrap(await listSavedLists()).lists;

function useOwner() {
  const { status, session } = useSession();
  return { enabled: status === "signedIn", owner: session?.user.id ?? "" };
}

/** Los planes que guardé. */
export function useSavedPlans() {
  const { enabled, owner } = useOwner();
  return useQuery({ queryKey: savedPlansKey(owner), enabled, queryFn: fetchSavedPlans });
}

/** Los lugares que guardé. */
export function useSavedPlaces() {
  const { enabled, owner } = useOwner();
  return useQuery({ queryKey: savedPlacesKey(owner), enabled, queryFn: fetchSavedPlaces });
}

/** Mis listas y las de grupo de mis viajes. */
export function useLists() {
  const { enabled, owner } = useOwner();
  return useQuery({ queryKey: listsKey(owner), enabled, queryFn: fetchLists });
}

/** Una lista con sus planes y lugares. */
export function useList(listId: string) {
  const { enabled, owner } = useOwner();
  return useQuery({
    queryKey: listKey(owner, listId),
    enabled,
    queryFn: async (): Promise<SavedList> => unwrap(await getSavedList(listId)),
  });
}

/** Deja la marca `saved` de la ficha del plan (si está en la caché) como corresponde. */
function markPlan(queryClient: QueryClient, owner: string, planId: string, saved: boolean) {
  queryClient.setQueryData<PlanDetail>(planKey(owner, planId), (plan) =>
    plan === undefined ? plan : { ...plan, saved },
  );
}

/**
 * Guarda (`true`) o quita de guardados (`false`) un plan: la ficha del plan en la caché lleva la
 * marca `saved`, la lista de guardados se vuelve a pedir y, al guardar, el plan se baja ya para
 * verlo sin conexión. Idempotente: guardar un plan guardado no cambia nada.
 */
export function useToggleSavedPlan(planId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, boolean>({
    mutationFn: async (save) => {
      unwrap(save ? await savePlan(planId) : await unsavePlan(planId));
    },
    onSuccess: async (_data, save) => {
      // Una ficha pedida antes de guardar traería `saved` viejo: se descarta antes de marcarla.
      await queryClient.cancelQueries({ queryKey: planKey(owner, planId) });
      markPlan(queryClient, owner, planId, save);
      if (save) {
        // El plan queda en la caché guardada y, con wifi, sus miniaturas en el móvil.
        void prefetchPlanForOffline(queryClient, planId, {
          profileId: owner,
          wifi: getNetwork().wifi,
        });
      } else {
        queryClient.setQueryData<PlanSummary[]>(savedPlansKey(owner), (plans) =>
          plans?.filter((plan) => plan.id !== planId),
        );
        forgetPlanFiles(owner, planId);
      }
      await queryClient.invalidateQueries({ queryKey: savedPlansKey(owner) });
    },
  });
}

/** Guarda una parada de un plan como lugar suelto. */
export function useSaveStop(planId: string, stopId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<SavedPlace, ApiFailure>({
    mutationFn: async () => unwrap(await savePlace(planId, stopId)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: savedPlacesKey(owner) });
    },
  });
}

/** Quita un lugar de guardados (y, con él, de las listas en que estaba). */
export function useDeleteSavedPlace() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, string>({
    mutationFn: async (placeId) => {
      unwrap(await deleteSavedPlace(placeId));
    },
    onSuccess: async (_data, placeId) => {
      queryClient.setQueryData<SavedPlace[]>(savedPlacesKey(owner), (places) =>
        places?.filter((place) => place.id !== placeId),
      );
      await queryClient.invalidateQueries({ queryKey: ["guardados", owner] });
    },
  });
}

/** Crea una lista (solo yo, de grupo con un viaje, o pública en mi perfil). */
export function useCreateList() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<SavedList, ApiFailure, ListInput>({
    mutationFn: async (input) => unwrap(await createSavedList(input)),
    onSuccess: async (list) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey(owner) }),
        // Una lista pública sale en mi página de creador.
        list.visibility === "public"
          ? queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner, "creador"] })
          : Promise.resolve(),
      ]);
    },
  });
}

/**
 * Cambia el nombre o quién ve la lista (solo quien la creó). Si era o pasa a ser pública, su página
 * pública y las de creador (que la enseñan) también se vuelven a pedir.
 */
export function useUpdateList(listId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<SavedList, ApiFailure, ListInput>({
    mutationFn: async (input) => unwrap(await updateSavedList(listId, input)),
    onSuccess: async (list) => {
      queryClient.setQueryData(listKey(owner, listId), list);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey(owner) }),
        queryClient.invalidateQueries({ queryKey: publicListKey(owner, listId) }),
        queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner, "creador"] }),
      ]);
    },
  });
}

/** Borra una lista. Solo quien la creó puede: para el resto, `ApiFailure` con estado 403. */
export function useDeleteList(listId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure>({
    mutationFn: async () => {
      unwrap(await deleteSavedList(listId));
    },
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: listKey(owner, listId) });
      await queryClient.invalidateQueries({ queryKey: listsKey(owner) });
    },
  });
}

/** Añade un plan o un lugar guardados a la lista. */
export function useAddListItem(listId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, { planId: string } | { placeId: string }>({
    mutationFn: async (item) => unwrap(await addListItem(listId, item)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey(owner, listId) }),
        queryClient.invalidateQueries({ queryKey: listsKey(owner) }),
      ]);
    },
  });
}

/** Quita un elemento de la lista (no lo quita de guardados). */
export function useRemoveListItem(listId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, string>({
    mutationFn: async (itemId) => {
      unwrap(await removeListItem(listId, itemId));
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey(owner, listId) }),
        queryClient.invalidateQueries({ queryKey: listsKey(owner) }),
      ]);
    },
  });
}

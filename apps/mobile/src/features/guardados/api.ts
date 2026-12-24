import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de Guardados: planes, lugares y listas de la persona. Todas necesitan sesión. Ninguna
// lanza: devuelven `ApiResult`. Los tipos salen del cliente generado.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const PLANS = "/v1/guardados/planes";
const PLAN = "/v1/guardados/planes/{planId}";
const PLACES = "/v1/guardados/lugares";
const PLACE = "/v1/guardados/lugares/{placeId}";
const LISTS = "/v1/guardados/listas";
const LIST = "/v1/guardados/listas/{listId}";
const ITEMS = "/v1/guardados/listas/{listId}/elementos";
const ITEM = "/v1/guardados/listas/{listId}/elementos/{itemId}";

export type SavedPlans = Json<paths[typeof PLANS]["get"]["responses"][200]>;
export type SavedPlace = Json<paths[typeof PLACES]["get"]["responses"][200]>["places"][number];
export type SavedListSummary = Json<paths[typeof LISTS]["get"]["responses"][200]>["lists"][number];
export type SavedList = Json<paths[typeof LIST]["get"]["responses"][200]>;
export type SavedListItem = SavedList["items"][number];
export type ListVisibility = SavedListSummary["visibility"];
export type ListInput = {
  name: string;
  visibility: ListVisibility;
  tripId: string | null;
};

export const listSavedPlans = async () =>
  await guarded(async () => await getApiClient().GET(PLANS));

/** Guardar es idempotente: guardar dos veces es lo mismo que una. */
export const savePlan = async (planId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().PUT(PLAN, { params: { path: { planId } } }),
  );

export const unsavePlan = async (planId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(PLAN, { params: { path: { planId } } }),
  );

export const listSavedPlaces = async () =>
  await guarded(async () => await getApiClient().GET(PLACES));

/** Guarda una parada de un plan como lugar suelto. */
export const savePlace = async (planId: string, stopId: string) =>
  await guarded(async () => await getApiClient().POST(PLACES, { body: { planId, stopId } }));

export const deleteSavedPlace = async (placeId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(PLACE, { params: { path: { placeId } } }),
  );

export const listSavedLists = async () =>
  await guarded(async () => await getApiClient().GET(LISTS));

export const createSavedList = async (body: ListInput) =>
  await guarded(async () => await getApiClient().POST(LISTS, { body }));

export const getSavedList = async (listId: string) =>
  await guarded(async () => await getApiClient().GET(LIST, { params: { path: { listId } } }));

/** Solo quien creó la lista cambia su visibilidad o su viaje (403 para el resto). */
export const updateSavedList = async (listId: string, body: ListInput) =>
  await guarded(async () => await getApiClient().PUT(LIST, { params: { path: { listId } }, body }));

/** Solo quien creó la lista la borra (403 para el resto). */
export const deleteSavedList = async (listId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(LIST, { params: { path: { listId } } }),
  );

export const addListItem = async (listId: string, item: { planId: string } | { placeId: string }) =>
  await guarded(
    async () => await getApiClient().POST(ITEMS, { params: { path: { listId } }, body: item }),
  );

export const removeListItem = async (listId: string, itemId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(ITEM, { params: { path: { listId, itemId } } }),
  );

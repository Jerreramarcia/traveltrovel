import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../../lib/api";
import { guarded } from "../../../lib/apiResult";

// Llamadas de «Mis planes» (con sesión). Ninguna lanza: devuelven `ApiResult`.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const MINE = "/v1/mis-planes";
const DRAFT = "/v1/mis-planes/{planId}/borrador";
const RELOAD = "/v1/mis-planes/{planId}/borrador/recargar";
const BUDGET = "/v1/mis-planes/{planId}/borrador/presupuesto";
const SUBMIT = "/v1/mis-planes/{planId}/enviar";
const NEW_VERSION = "/v1/mis-planes/{planId}/nueva-version";
const HIDE = "/v1/mis-planes/{planId}/ocultar";
const SHOW = "/v1/mis-planes/{planId}/mostrar";
const ONE_MINE = "/v1/mis-planes/{planId}";

export type MyPlan = Json<paths[typeof MINE]["get"]["responses"][200]>["plans"][number];

// El cliente generado pierde el `null` de los campos que apuntan a un tipo con nombre (ritmo y
// nivel de precio), y el borrador los trae vacíos: se devuelve aquí.
type Wire = Json<paths[typeof DRAFT]["get"]["responses"][200]>;
type WireDay = Wire["itinerary"][number];
type WireStop = WireDay["stops"][number];
export type DraftStop = Omit<WireStop, "priceLevel"> & {
  priceLevel: WireStop["priceLevel"] | null;
};
export type DraftDay = Omit<WireDay, "stops"> & { stops: DraftStop[] };
export type DraftDetails = Omit<Wire["details"], "pace"> & {
  pace: Wire["details"]["pace"] | null;
};
export type Draft = Omit<Wire, "details" | "itinerary"> & {
  details: DraftDetails;
  itinerary: DraftDay[];
};
export type DraftUpdate = Omit<Draft, "planId" | "version">;
type WireUpdate = Json<NonNullable<paths[typeof DRAFT]["put"]["requestBody"]>>;

const of = (planId: string) => ({ params: { path: { planId } } });

export const listMyPlans = async () => await guarded(async () => await getApiClient().GET(MINE));

export const createPlan = async (tripId: string) =>
  await guarded<Draft>(async () => await getApiClient().POST(MINE, { body: { tripId } }));

export const getDraft = async (planId: string) =>
  await guarded<Draft>(async () => await getApiClient().GET(DRAFT, of(planId)));

/** `ifMatch`: el `updatedAt` del borrador editado; si otro dispositivo guardó después, 412. */
export const putDraft = async (planId: string, body: DraftUpdate, ifMatch?: string) =>
  await guarded<Draft>(
    async () =>
      await getApiClient().PUT(DRAFT, {
        params: {
          path: { planId },
          ...(ifMatch === undefined ? {} : { header: { "if-match": ifMatch } }),
        },
        body: body as WireUpdate,
      }),
  );

export const reloadDraft = async (planId: string) =>
  await guarded<Draft>(async () => await getApiClient().POST(RELOAD, of(planId)));

export const getDraftBudget = async (planId: string) =>
  await guarded(async () => await getApiClient().GET(BUDGET, of(planId)));

export const submitPlan = async (planId: string) =>
  await guarded(
    async () => await getApiClient().POST(SUBMIT, { ...of(planId), body: { confirmed: true } }),
  );

export const startNewVersion = async (planId: string) =>
  await guarded<Draft>(async () => await getApiClient().POST(NEW_VERSION, of(planId)));

export const hidePlan = async (planId: string) =>
  await guarded(async () => await getApiClient().POST(HIDE, of(planId)));

export const showPlan = async (planId: string) =>
  await guarded(async () => await getApiClient().POST(SHOW, of(planId)));

/** Solo un plan que nunca se publicó. */
export const deletePlan = async (planId: string) =>
  await guarded<undefined>(async () => await getApiClient().DELETE(ONE_MINE, of(planId)));

/** Sube la foto difuminada: una foto nueva del plan (la del viaje no cambia). */
export { uploadDraftPhoto } from "../../medios";

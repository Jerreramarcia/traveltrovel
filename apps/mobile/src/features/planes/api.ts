import type { paths } from "@app/contracts/client";
import { apiBaseUrl, getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de los planes públicos. Ninguna lanza: devuelven `ApiResult`. Funcionan sin sesión; con
// ella la API añade `saved`. Los tipos salen del cliente generado.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const LIST = "/v1/planes";
const ONE = "/v1/planes/{planId}";

export type PlanList = Json<paths[typeof LIST]["get"]["responses"][200]>;
export type PlanSummary = PlanList["plans"][number];
export type PlanDetail = Json<paths[typeof ONE]["get"]["responses"][200]>;
export type PlanCategory = PlanSummary["categories"][number];
export type PlanMedia = PlanDetail["media"][number];
export type PlanDay = PlanDetail["itinerary"][number];
export type PlanStop = PlanDay["stops"][number];
export type PlanDuration = "1" | "2" | "3" | "4+";

const USE = "/v1/planes/{planId}/usar";
const USE_OPTIONS = "/v1/planes/{planId}/usar/opciones";
const TO_MY_DAY = "/v1/planes/{planId}/paradas/{stopId}/a-mi-dia";

export type UseOptions = Json<paths[typeof USE_OPTIONS]["get"]["responses"][200]>;
export type UseOption = UseOptions["trips"][number];
export type UsePlanInput = Json<NonNullable<paths[typeof USE]["post"]["requestBody"]>>;

/** El orden de la lista: el de siempre (relevancia o, sin texto, usos) o «Mejor valorados». */
export type PlanOrder = NonNullable<
  NonNullable<paths[typeof LIST]["get"]["parameters"]["query"]>["order"]
>;

/**
 * Lo que se pregunta a la lista: texto, estilo (categoría), duración, «destacados», «Solo Plan
 * probado», la nota mínima y el orden.
 */
export type PlanQuery = {
  q?: string;
  categoria?: PlanCategory;
  duracion?: PlanDuration;
  destacados?: boolean;
  verified?: boolean;
  minRating?: number;
  order?: PlanOrder;
};

/** Planes por página: el máximo de la API (los planes de partida caben de sobra). */
export const PLAN_PAGE_LIMIT = 50;

/** Una página de planes publicados. */
export const listPlans = async (query: PlanQuery, cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET(LIST, {
        params: {
          query: {
            limit: PLAN_PAGE_LIMIT,
            ...(query.q === undefined || query.q.trim() === "" ? {} : { q: query.q.trim() }),
            ...(query.categoria === undefined ? {} : { categoria: query.categoria }),
            ...(query.duracion === undefined ? {} : { duracion: query.duracion }),
            ...(query.destacados === undefined
              ? {}
              : { destacados: query.destacados ? ("true" as const) : ("false" as const) }),
            // Solo `true` filtra (`false` no quiere decir «sin insignia»): no se manda.
            ...(query.verified === true ? { verified: "true" as const } : {}),
            ...(query.minRating === undefined ? {} : { minRating: query.minRating }),
            ...(query.order === undefined || query.order === "relevance"
              ? {}
              : { order: query.order }),
            ...(cursor === null ? {} : { cursor }),
          },
        },
      }),
  );

/** La ficha de un plan publicado. */
export const getPlan = async (planId: string) =>
  await guarded(async () => await getApiClient().GET(ONE, { params: { path: { planId } } }));

/**
 * Dirección de un medio del plan, pública (sin cabecera de sesión): la foto o su miniatura, o el
 * vídeo (que se sirve por rangos) o su portada.
 */
export function planMediaUri(
  planId: string,
  mediaId: string,
  variant: "imagen" | "miniatura" | "video" | "portada",
): string {
  return `${apiBaseUrl()}/v1/planes/${encodeURIComponent(planId)}/medios/${encodeURIComponent(mediaId)}/${variant}`;
}

/** Los viajes donde puedo meter el plan y los días de empezar en los que cabe (con sesión). */
export const getUseOptions = async (planId: string) =>
  await guarded(
    async () => await getApiClient().GET(USE_OPTIONS, { params: { path: { planId } } }),
  );

/** Mete el plan en un viaje mío, o crea uno que empieza el día de llegada. */
export const postUsePlan = async (planId: string, body: UsePlanInput, key: string) =>
  await guarded(
    async () =>
      await getApiClient().POST(USE, {
        params: { path: { planId }, header: { "idempotency-key": key } },
        body,
      }),
  );

/** Copia una parada del plan al final de un día de un viaje mío. */
export const addStopToDay = async (
  planId: string,
  stopId: string,
  body: { tripId: string; dayNumber: number },
) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().POST(TO_MY_DAY, { params: { path: { planId, stopId } }, body }),
  );

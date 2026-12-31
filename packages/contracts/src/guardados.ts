import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { ProfileLinkSchema } from "./comunidad.js";
import { PlanMediaSchema, PlanSummarySchema } from "./planes.js";

// `public`: «Pública en mi perfil» (fase 6b); solo con «Perfil público» encendido.
export const LIST_VISIBILITIES = ["private", "trip", "public"] as const;

export const SavedPlanListSchema = z
  .object({ plans: z.array(PlanSummarySchema) })
  .openapi("SavedPlanList");

export const SavedPlaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    kind: z.string(),
    neighborhood: z.string(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    planId: z.uuid(),
    planTitle: z.string(),
  })
  .openapi("SavedPlace");
export type SavedPlace = z.infer<typeof SavedPlaceSchema>;

export const SavedPlaceListSchema = z
  .object({ places: z.array(SavedPlaceSchema) })
  .openapi("SavedPlaceList");

export const SavePlaceInputSchema = z
  .object({ planId: z.uuid(), stopId: z.uuid() })
  .openapi("SavePlaceInput");

export const ListInputSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    visibility: z.enum(LIST_VISIBILITIES),
    tripId: z.uuid().nullable(),
  })
  .refine((value) => (value.visibility === "trip") === (value.tripId !== null), {
    error: "tripId solo va (y es obligatorio) en las listas de grupo",
    path: ["tripId"],
  })
  .openapi("ListInput");
export type ListInput = z.infer<typeof ListInputSchema>;

export const ListItemSchema = z
  .object({
    id: z.uuid(),
    // Con nombre propio: sin él el cliente generado pinta `PlanSummary & (Record<string, never> | null)`.
    plan: PlanSummarySchema.nullable().openapi("ListItemPlan"),
    place: SavedPlaceSchema.nullable().openapi("ListItemPlace"),
  })
  .openapi("ListItem");

export const SavedListSummarySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    visibility: z.enum(LIST_VISIBILITIES),
    tripId: z.uuid().nullable(),
    /** `true` si quien pregunta la creó: solo esa persona cambia su visibilidad o la borra. */
    mine: z.boolean(),
    itemCount: z.number().int().min(0),
  })
  .openapi("SavedListSummary");

export const SavedListSchema = SavedListSummarySchema.extend({
  /** `true` si la moderación la retiró: pasó a «Solo yo» y ya no puede volver a ser pública. */
  moderated: z.boolean(),
  items: z.array(ListItemSchema),
}).openapi("SavedList");
export type SavedList = z.infer<typeof SavedListSchema>;

export const SavedListsSchema = z
  .object({ lists: z.array(SavedListSummarySchema) })
  .openapi("SavedLists");

// --- Listas públicas (fase 6b) -------------------------------------------------------------

/** Un medio de un plan con su plan: se sirve en `/v1/planes/{planId}/medios/{id}/…`. */
export const PlanMediaRefSchema = PlanMediaSchema.extend({ planId: z.uuid() }).openapi(
  "PlanMediaRef",
);
export type PlanMediaRef = z.infer<typeof PlanMediaRefSchema>;

/**
 * Un lugar de una lista pública: la copia de la parada (nombre, tipo, barrio, coordenadas y plan).
 * `planId` y `planTitle` van a `null` si su plan ya no se ve públicamente (oculto, retirado o
 * borrado): el lugar sigue, sin enlace a un plan que no se puede abrir.
 */
// Sin `extend` de `SavedPlace`: el documento lo pintaría como `allOf` y el `planId` de `SavedPlace`
// (no nulo) seguiría mandando.
export const PublicPlaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    kind: z.string(),
    neighborhood: z.string(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    planId: z.uuid().nullable(),
    planTitle: z.string().nullable(),
  })
  .openapi("PublicPlace");
export type PublicPlace = z.infer<typeof PublicPlaceSchema>;

// Con nombre propio y sus campos planos: con `PlanMediaRefSchema.nullable()` el OpenAPI sale como
// `allOf: [PlanMedia, {planId} | null]`, que no admite `null` (y el cliente generado tampoco).
const PublicListCoverSchema = z
  .object({ ...PlanMediaSchema.shape, planId: z.uuid() })
  .nullable()
  .openapi("PublicListCover");

export const PublicListItemSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("plan"), plan: PlanSummarySchema }).openapi("PublicListPlanItem"),
    z.object({ type: z.literal("place"), place: PublicPlaceSchema }).openapi("PublicListPlaceItem"),
  ])
  .openapi("PublicListItem");
export type PublicListItem = z.infer<typeof PublicListItemSchema>;

/** Una lista pública en el perfil de su dueña. `cover`: la foto del primer plan con foto. */
export const PublicListSummarySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    cover: PublicListCoverSchema,
    itemCount: z.number().int().min(0),
  })
  .openapi("PublicListSummary");
export type PublicListSummary = z.infer<typeof PublicListSummarySchema>;

/** Una lista pública por su enlace, sin sesión: solo salen los planes publicados y visibles. */
export const PublicListSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    cover: PublicListCoverSchema,
    owner: z
      .object({ name: z.string(), profileLink: ProfileLinkSchema })
      .openapi("PublicListOwner"),
    items: z.array(PublicListItemSchema),
  })
  .openapi("PublicList");
export type PublicList = z.infer<typeof PublicListSchema>;

export const AddListItemInputSchema = z
  .union([z.object({ planId: z.uuid() }), z.object({ placeId: z.uuid() })])
  .openapi("AddListItemInput");

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const notFound = { content: errorContent, description: "No existe o no puedes verlo" };
const profileNotPublic = {
  content: errorContent,
  description: "PROFILE_NOT_PUBLIC: una lista pública necesita «Perfil público» encendido",
};
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });
const PlanParamsSchema = z.object({ planId: z.uuid() });
const PlaceParamsSchema = z.object({ placeId: z.uuid() });
const ListParamsSchema = z.object({ listId: z.uuid() });
const ListItemParamsSchema = z.object({ listId: z.uuid(), itemId: z.uuid() });

export const listSavedPlansRoute = createRoute({
  method: "get",
  path: "/v1/guardados/planes",
  security: bearer,
  responses: {
    200: { content: json(SavedPlanListSchema), description: "Planes guardados" },
    401: unauthenticated,
  },
});

export const savePlanRoute = createRoute({
  method: "put",
  path: "/v1/guardados/planes/{planId}",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    204: { description: "Plan guardado (idempotente)" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const unsavePlanRoute = createRoute({
  method: "delete",
  path: "/v1/guardados/planes/{planId}",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    204: { description: "Plan quitado de guardados" },
    400: invalid,
    401: unauthenticated,
  },
});

export const listSavedPlacesRoute = createRoute({
  method: "get",
  path: "/v1/guardados/lugares",
  security: bearer,
  responses: {
    200: { content: json(SavedPlaceListSchema), description: "Lugares guardados" },
    401: unauthenticated,
  },
});

export const savePlaceRoute = createRoute({
  method: "post",
  path: "/v1/guardados/lugares",
  security: bearer,
  request: { body: body(SavePlaceInputSchema) },
  responses: {
    201: { content: json(SavedPlaceSchema), description: "Lugar guardado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const deleteSavedPlaceRoute = createRoute({
  method: "delete",
  path: "/v1/guardados/lugares/{placeId}",
  security: bearer,
  request: { params: PlaceParamsSchema },
  responses: {
    204: { description: "Lugar quitado" },
    400: invalid,
    401: unauthenticated,
  },
});

export const listSavedListsRoute = createRoute({
  method: "get",
  path: "/v1/guardados/listas",
  security: bearer,
  responses: {
    200: { content: json(SavedListsSchema), description: "Listas propias y de grupo" },
    401: unauthenticated,
  },
});

export const createSavedListRoute = createRoute({
  method: "post",
  path: "/v1/guardados/listas",
  security: bearer,
  request: { body: body(ListInputSchema) },
  responses: {
    201: { content: json(SavedListSchema), description: "Lista creada" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: profileNotPublic,
  },
});

export const getSavedListRoute = createRoute({
  method: "get",
  path: "/v1/guardados/listas/{listId}",
  security: bearer,
  request: { params: ListParamsSchema },
  responses: {
    200: { content: json(SavedListSchema), description: "Lista con sus elementos" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const updateSavedListRoute = createRoute({
  method: "put",
  path: "/v1/guardados/listas/{listId}",
  security: bearer,
  request: { params: ListParamsSchema, body: body(ListInputSchema) },
  responses: {
    200: { content: json(SavedListSchema), description: "Lista actualizada" },
    400: {
      content: errorContent,
      description: "Petición inválida (también: una de grupo no pasa a pública)",
    },
    401: unauthenticated,
    403: { content: errorContent, description: "Solo quien la creó puede hacerlo" },
    404: notFound,
    409: {
      content: errorContent,
      description:
        "PROFILE_NOT_PUBLIC, o INVALID_REQUEST si la retiró la moderación (no vuelve a ser pública)",
    },
  },
});

export const deleteSavedListRoute = createRoute({
  method: "delete",
  path: "/v1/guardados/listas/{listId}",
  security: bearer,
  request: { params: ListParamsSchema },
  responses: {
    204: { description: "Lista eliminada" },
    400: invalid,
    401: unauthenticated,
    403: { content: errorContent, description: "Solo quien la creó puede hacerlo" },
    404: notFound,
  },
});

export const addListItemRoute = createRoute({
  method: "post",
  path: "/v1/guardados/listas/{listId}/elementos",
  security: bearer,
  request: { params: ListParamsSchema, body: body(AddListItemInputSchema) },
  responses: {
    201: { content: json(ListItemSchema), description: "Elemento añadido" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const removeListItemRoute = createRoute({
  method: "delete",
  path: "/v1/guardados/listas/{listId}/elementos/{itemId}",
  security: bearer,
  request: { params: ListItemParamsSchema },
  responses: {
    204: { description: "Elemento quitado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

// Pública: sin `security`, el documento no exige sesión. Límite por IP (RATE_LIMIT_30).
export const getPublicListRoute = createRoute({
  method: "get",
  path: "/v1/listas/{listId}",
  request: { params: ListParamsSchema },
  responses: {
    200: { content: json(PublicListSchema), description: "Lista pública con sus elementos" },
    400: invalid,
    404: { content: errorContent, description: "No existe o no es pública" },
    429: { content: errorContent, description: "RATE_LIMITED" },
  },
});

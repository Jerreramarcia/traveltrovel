import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

export const PlaceSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    address: z.string().max(200).nullable(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    source: z.enum(["search", "map", "link"]),
    // Identificador del sitio en el proveedor de origen, si lo hay. Opaco para la app.
    ref: z.string().max(200).nullable(),
  })
  .openapi("Place");
export type Place = z.infer<typeof PlaceSchema>;

export const TravelSchema = z
  .object({
    distanceMeters: z.number().int().min(0),
    minutes: z.number().int().min(1),
    mode: z.literal("walk"),
    estimator: z.string().min(1),
  })
  .openapi("Travel");
export type Travel = z.infer<typeof TravelSchema>;

// `z.coerce.number()` convierte "" en 0, y `?lat=` acabaría siendo (0, 0): un valor vacío cuenta
// como ausente (falla si es obligatorio) en vez de como cero.
const emptyIsAbsent = (value: unknown) => (value === "" ? undefined : value);
const LatSchema = z.preprocess(emptyIsAbsent, z.coerce.number().min(-90).max(90));
const LngSchema = z.preprocess(emptyIsAbsent, z.coerce.number().min(-180).max(180));
const OptionalLatSchema = z.preprocess(
  emptyIsAbsent,
  z.coerce.number().min(-90).max(90).optional(),
);
const OptionalLngSchema = z.preprocess(
  emptyIsAbsent,
  z.coerce.number().min(-180).max(180).optional(),
);

export const PlaceSearchQuerySchema = z.object({
  q: z.string().trim().min(3).max(200),
  lat: OptionalLatSchema,
  lng: OptionalLngSchema,
  limit: z.coerce.number().int().min(1).max(10).default(8),
});

export const ReversePlaceQuerySchema = z.object({ lat: LatSchema, lng: LngSchema });

export const PlaceLinkRequestSchema = z
  .object({ text: z.string().min(1).max(2000) })
  .openapi("PlaceLinkRequest");

export const TravelQuerySchema = z.object({
  fromLat: LatSchema,
  fromLng: LngSchema,
  toLat: LatSchema,
  toLng: LngSchema,
});

export const PlaceListSchema = z.object({ places: z.array(PlaceSchema) }).openapi("PlaceList");
export const PlaceResultSchema = z.object({ place: PlaceSchema }).openapi("PlaceResult");

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const rateLimited = { content: errorContent, description: "RATE_LIMITED" };
const unavailable = { content: errorContent, description: "PLACES_UNAVAILABLE" };

export const searchPlacesRoute = createRoute({
  method: "get",
  path: "/v1/lugares/buscar",
  security: bearer,
  request: { query: PlaceSearchQuerySchema },
  responses: {
    200: {
      content: { "application/json": { schema: PlaceListSchema } },
      description: "Sitios que coinciden con la búsqueda",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
    429: rateLimited,
    503: unavailable,
  },
});

export const reversePlaceRoute = createRoute({
  method: "get",
  path: "/v1/lugares/inverso",
  security: bearer,
  request: { query: ReversePlaceQuerySchema },
  responses: {
    200: {
      content: { "application/json": { schema: PlaceResultSchema } },
      description: "Sitio en esas coordenadas",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
    404: { content: errorContent, description: "No hay ningún sitio ahí" },
    429: rateLimited,
    503: unavailable,
  },
});

export const resolvePlaceLinkRoute = createRoute({
  method: "post",
  path: "/v1/lugares/enlace",
  security: bearer,
  request: {
    body: { content: { "application/json": { schema: PlaceLinkRequestSchema } }, required: true },
  },
  responses: {
    200: {
      content: { "application/json": { schema: PlaceResultSchema } },
      description: "Sitio al que apunta el enlace",
    },
    400: { content: errorContent, description: "Petición inválida o PLACE_LINK_UNRECOGNIZED" },
    401: unauthenticated,
    429: rateLimited,
    503: unavailable,
  },
});

export const travelBetweenRoute = createRoute({
  method: "get",
  path: "/v1/lugares/traslado",
  security: bearer,
  request: { query: TravelQuerySchema },
  responses: {
    200: {
      content: { "application/json": { schema: TravelSchema } },
      description: "Traslado a pie estimado entre dos puntos",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
  },
});

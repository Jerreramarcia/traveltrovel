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

// `buscar` sigue en GET: su sesgo `lat`/`lng` es siempre el destino del viaje, nunca la posición del
// teléfono. Las coordenadas de la persona (`inverso`, `traslado`) van en el cuerpo de un POST, porque
// la URL con su consulta queda en los registros de Cloudflare antes de que corra nuestro código.
// Solo en `buscar`: un valor vacío cuenta como ausente.
const optionalCoordinate = (limit: number) =>
  z
    .string()
    .trim()
    .transform((value) => (value === "" ? undefined : Number(value)))
    .pipe(z.number().min(-limit).max(limit).optional())
    .optional()
    .openapi({ type: "number" });
const LatSchema = z.number().min(-90).max(90);
const LngSchema = z.number().min(-180).max(180);
const OptionalLatSchema = optionalCoordinate(90);
const OptionalLngSchema = optionalCoordinate(180);

export const PlaceSearchQuerySchema = z.object({
  q: z.string().trim().min(3).max(200),
  lat: OptionalLatSchema,
  lng: OptionalLngSchema,
  limit: z.coerce.number().int().min(1).max(10).default(8),
});

export const ReversePlaceRequestSchema = z
  .object({ lat: LatSchema, lng: LngSchema })
  .openapi("ReversePlaceRequest");

export const PlaceLinkRequestSchema = z
  .object({ text: z.string().min(1).max(2000) })
  .openapi("PlaceLinkRequest");

export const TravelRequestSchema = z
  .object({
    fromLat: LatSchema,
    fromLng: LngSchema,
    toLat: LatSchema,
    toLng: LngSchema,
  })
  .openapi("TravelRequest");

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
  method: "post",
  path: "/v1/lugares/inverso",
  security: bearer,
  request: {
    body: {
      content: { "application/json": { schema: ReversePlaceRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: PlaceResultSchema } },
      description:
        "Sitio en esas coordenadas; si el proveedor no está o no conoce el punto, un sitio con nombre de coordenadas (`source: map`)",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
    429: rateLimited,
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
  method: "post",
  path: "/v1/lugares/traslado",
  security: bearer,
  request: {
    body: { content: { "application/json": { schema: TravelRequestSchema } }, required: true },
  },
  responses: {
    200: {
      content: { "application/json": { schema: TravelSchema } },
      description: "Traslado a pie estimado entre dos puntos",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
  },
});

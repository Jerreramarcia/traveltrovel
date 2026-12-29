import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { PlaceSchema, TravelSchema } from "./lugares.js";
import { CurrencySchema, StopFieldsSchema } from "./schemas.js";

// Fecha `YYYY-MM-DD` real (rechaza "2026-02-30") y hora `HH:mm` de 24 h.
const DateSchema = z.iso.date();

export const TRIP_STATUSES = ["upcoming", "ongoing", "past"] as const;

export const TripRoleSchema = z
  .enum(["organizer", "traveler", "spender", "viewer"])
  .openapi("TripRole");
export type TripRole = z.infer<typeof TripRoleSchema>;

const TripNameSchema = z.string().trim().min(1).max(80);
const DayNumberSchema = z.number().int().min(1);

export const StopSchema = z
  .object({
    id: z.uuid(),
    dayNumber: DayNumberSchema,
    position: z.number().int().min(0),
    place: PlaceSchema,
    ...StopFieldsSchema.shape,
    travelFromPrevious: z.union([TravelSchema, z.null()]),
    // «Cómo llegar a la siguiente»: solo de salida, lo escribe usar un plan.
    travelNote: z.string().max(200).nullable(),
    // Parada copiada de un plan (solo lectura).
    sourcePlan: z
      .object({ planId: z.uuid(), version: z.number().int().min(1), stopId: z.uuid() })
      .nullable(),
  })
  .openapi("Stop");
export type Stop = z.infer<typeof StopSchema>;

export const TripSummarySchema = z
  .object({
    id: z.uuid(),
    name: TripNameSchema,
    destination: PlaceSchema,
    timeZone: z.string().min(1),
    startDate: DateSchema,
    endDate: DateSchema,
    status: z.enum(TRIP_STATUSES),
    archived: z.boolean(),
    dayCount: z.number().int().min(1),
    stopCount: z.number().int().min(0),
    myRole: TripRoleSchema,
    // Moneda del viaje: en ella se convierten y se suman los gastos.
    currency: CurrencySchema,
  })
  .openapi("TripSummary");
export type TripSummary = z.infer<typeof TripSummarySchema>;

export const TripDaySchema = z.object({
  dayNumber: DayNumberSchema,
  date: DateSchema,
  stops: z.array(StopSchema),
});
export type TripDay = z.infer<typeof TripDaySchema>;

export const TripSchema = TripSummarySchema.extend({
  days: z.array(TripDaySchema),
  // Plan usado en el viaje (solo lectura).
  plan: z.object({ planId: z.uuid(), title: z.string(), authorName: z.string() }).nullable(),
}).openapi("Trip");
export type Trip = z.infer<typeof TripSchema>;

// La regla de los 90 días vive en el dominio de la API, no aquí.
const endNotBeforeStart = (value: { startDate?: string; endDate?: string }) =>
  value.startDate === undefined || value.endDate === undefined || value.startDate <= value.endDate;
const endNotBeforeStartIssue = {
  message: "endDate no puede ser anterior a startDate",
  path: ["endDate"],
};

const TripFieldsSchema = z.object({
  name: TripNameSchema,
  destination: PlaceSchema,
  startDate: DateSchema,
  endDate: DateSchema,
  // Opcional: al crear, por defecto la del perfil; al editar, TRIP_CURRENCY_LOCKED si ya hay gastos.
  currency: CurrencySchema.optional(),
});

export const TripCreateSchema = TripFieldsSchema.extend({ id: z.uuid().optional() })
  .refine(endNotBeforeStart, endNotBeforeStartIssue)
  .openapi("TripCreate");
export type TripCreate = z.infer<typeof TripCreateSchema>;

export const TripPatchSchema = TripFieldsSchema.partial()
  .refine(endNotBeforeStart, endNotBeforeStartIssue)
  .openapi("TripPatch");
export type TripPatch = z.infer<typeof TripPatchSchema>;

const StopCreateFieldsSchema = z.object({ place: PlaceSchema, ...StopFieldsSchema.shape });

export const StopCreateSchema = StopCreateFieldsSchema.partial()
  .required({ place: true })
  .extend({ id: z.uuid().optional(), dayNumber: DayNumberSchema })
  .openapi("StopCreate");
export type StopCreate = z.infer<typeof StopCreateSchema>;

export const StopPatchSchema = StopCreateFieldsSchema.partial().openapi("StopPatch");
export type StopPatch = z.infer<typeof StopPatchSchema>;

export const StopMoveSchema = z
  .object({ dayNumber: DayNumberSchema, index: z.number().int().min(0) })
  .openapi("StopMove");
export type StopMove = z.infer<typeof StopMoveSchema>;

export const TripListSchema = z.object({ trips: z.array(TripSummarySchema) }).openapi("TripList");

const TripParamsSchema = z.object({ tripId: z.uuid() });
const StopParamsSchema = z.object({ tripId: z.uuid(), stopId: z.uuid() });

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const notFound = { content: errorContent, description: "No existe o no es tuyo" };
const tripContent = { "application/json": { schema: TripSchema } };

export const listTripsRoute = createRoute({
  method: "get",
  path: "/v1/viajes",
  security: bearer,
  responses: {
    200: {
      content: { "application/json": { schema: TripListSchema } },
      description: "Viajes de la persona",
    },
    401: unauthenticated,
  },
});

export const createTripRoute = createRoute({
  method: "post",
  path: "/v1/viajes",
  security: bearer,
  request: {
    body: { content: { "application/json": { schema: TripCreateSchema } }, required: true },
  },
  responses: {
    200: { content: tripContent, description: "El viaje ya existía (mismo dueño)" },
    201: { content: tripContent, description: "Viaje creado" },
    400: invalid,
    401: unauthenticated,
    409: { content: errorContent, description: "ID_CONFLICT" },
  },
});

export const getTripRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: tripContent, description: "Viaje con su itinerario" },
    401: unauthenticated,
    404: notFound,
  },
});

export const patchTripRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}",
  security: bearer,
  request: {
    params: TripParamsSchema,
    body: { content: { "application/json": { schema: TripPatchSchema } }, required: true },
  },
  responses: {
    200: { content: tripContent, description: "Viaje actualizado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: {
      content: errorContent,
      description: "TRIP_DAYS_HAVE_STOPS (details.days) o TRIP_CURRENCY_LOCKED",
    },
  },
});

export const deleteTripRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    204: { description: "Viaje eliminado" },
    401: unauthenticated,
    404: notFound,
  },
});

export const archiveTripRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/archivar",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: tripContent, description: "Viaje archivado" },
    401: unauthenticated,
    404: notFound,
  },
});

export const reopenTripRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/reabrir",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: tripContent, description: "Viaje reabierto" },
    401: unauthenticated,
    404: notFound,
  },
});

export const createStopRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/paradas",
  security: bearer,
  request: {
    params: TripParamsSchema,
    body: { content: { "application/json": { schema: StopCreateSchema } }, required: true },
  },
  responses: {
    201: { content: tripContent, description: "Parada añadida; viaje entero" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT" },
  },
});

export const patchStopRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}/paradas/{stopId}",
  security: bearer,
  request: {
    params: StopParamsSchema,
    body: { content: { "application/json": { schema: StopPatchSchema } }, required: true },
  },
  responses: {
    200: { content: tripContent, description: "Parada actualizada; viaje entero" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const deleteStopRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/paradas/{stopId}",
  security: bearer,
  request: { params: StopParamsSchema },
  responses: {
    200: { content: tripContent, description: "Parada eliminada; viaje entero" },
    401: unauthenticated,
    404: notFound,
  },
});

export const moveStopRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/paradas/{stopId}/mover",
  security: bearer,
  request: {
    params: StopParamsSchema,
    body: { content: { "application/json": { schema: StopMoveSchema } }, required: true },
  },
  responses: {
    200: { content: tripContent, description: "Parada movida; viaje entero" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

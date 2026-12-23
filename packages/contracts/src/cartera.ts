import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { PositiveMoneySchema } from "./gastos.js";
import { StopTimeSchema } from "./schemas.js";

export const BOOKING_KINDS = ["flight", "lodging", "transport", "activity", "other"] as const;
export const BOOKING_VISIBILITIES = ["group", "private"] as const;
export const BOOKING_CODE_FORMATS = ["qr", "aztec", "pdf417", "other"] as const;
// Tipos que acepta el servidor para los ficheros de una reserva (se comprueba la cabecera real).
export const BOOKING_FILE_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
// Topes: los aplica la API, no zod.
export const BOOKING_FILE_MAX_BYTES = 10_485_760;
export const BOOKING_MAX_FILES = 5;

export const BookingKindSchema = z.enum(BOOKING_KINDS).openapi("BookingKind");
export type BookingKind = z.infer<typeof BookingKindSchema>;
export const BookingVisibilitySchema = z.enum(BOOKING_VISIBILITIES).openapi("BookingVisibility");
export type BookingVisibility = z.infer<typeof BookingVisibilitySchema>;
export const BookingCodeFormatSchema = z.enum(BOOKING_CODE_FORMATS).openapi("BookingCodeFormat");
export type BookingCodeFormat = z.infer<typeof BookingCodeFormatSchema>;

const BookingCodeSchema = z.object({
  text: z.string().min(1).max(2000),
  format: BookingCodeFormatSchema,
});

// Fechas y horas locales tal como vienen en la reserva, sin zona.
const bookingFields = {
  kind: BookingKindSchema,
  title: z.string().trim().min(1).max(80),
  startDate: z.iso.date(),
  startTime: StopTimeSchema.nullable(),
  endDate: z.iso.date().nullable(),
  endTime: StopTimeSchema.nullable(),
  locator: z.string().max(40).nullable(),
  notes: z.string().max(500).nullable(),
  price: PositiveMoneySchema.nullable(),
  code: BookingCodeSchema.nullable(),
  visibility: BookingVisibilitySchema,
};

const endNotBeforeStart = (b: { startDate: string; endDate: string | null }) =>
  b.endDate === null || b.endDate >= b.startDate;
const endMessage = { message: "endDate before startDate", path: ["endDate"] };

export const BookingUpdateInputSchema = z
  .object(bookingFields)
  .refine(endNotBeforeStart, endMessage)
  .openapi("BookingUpdateInput");
export type BookingUpdateInput = z.infer<typeof BookingUpdateInputSchema>;

export const BookingInputSchema = z
  .object({ id: z.uuid().optional(), ...bookingFields })
  .refine(endNotBeforeStart, endMessage)
  .openapi("BookingInput");
export type BookingInput = z.infer<typeof BookingInputSchema>;

export const BookingFileSchema = z
  .object({
    id: z.uuid(),
    contentType: z.enum(BOOKING_FILE_TYPES),
    size: z.number().int().min(0),
    position: z.number().int().min(0),
  })
  .openapi("BookingFile");
export type BookingFile = z.infer<typeof BookingFileSchema>;

export const BookingSchema = z
  .object({
    id: z.uuid(),
    tripId: z.uuid(),
    ...bookingFields,
    files: z.array(BookingFileSchema),
    createdBy: z.object({ name: z.string() }).nullable(),
    mine: z.boolean(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("Booking");
export type Booking = z.infer<typeof BookingSchema>;

export const BookingListSchema = z
  .object({ bookings: z.array(BookingSchema) })
  .openapi("BookingList");
export type BookingList = z.infer<typeof BookingListSchema>;

export const BookingFileUploadSchema = z
  .object({
    id: z.uuid().optional(),
    file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
  })
  .openapi("BookingFileUpload");

const TripParamsSchema = z.object({ tripId: z.uuid() });
const BookingParamsSchema = z.object({ tripId: z.uuid(), bookingId: z.uuid() });
const BookingFileParamsSchema = z.object({
  tripId: z.uuid(),
  bookingId: z.uuid(),
  fileId: z.uuid(),
});

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const forbidden = { content: errorContent, description: "Miembro sin permiso" };
const notFound = {
  content: errorContent,
  description: "No existe, no eres miembro o es una reserva privada de otra persona",
};
const idConflict = {
  content: errorContent,
  description: "ID_CONFLICT: el id ya existe con otro contenido, otro autor u otro viaje",
};
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });

export const listBookingsRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/reservas",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(BookingListSchema), description: "Reservas del grupo y las propias" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const createBookingRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/reservas",
  security: bearer,
  request: { params: TripParamsSchema, body: body(BookingInputSchema) },
  responses: {
    201: { content: json(BookingSchema), description: "Reserva creada (o ya creada con ese id)" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: idConflict,
  },
});

export const getBookingRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}",
  security: bearer,
  request: { params: BookingParamsSchema },
  responses: {
    200: { content: json(BookingSchema), description: "Reserva" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const updateBookingRoute = createRoute({
  method: "put",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}",
  security: bearer,
  request: { params: BookingParamsSchema, body: body(BookingUpdateInputSchema) },
  responses: {
    200: { content: json(BookingSchema), description: "Reserva actualizada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const deleteBookingRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}",
  security: bearer,
  request: { params: BookingParamsSchema },
  responses: {
    204: { description: "Reserva eliminada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const uploadBookingFileRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros",
  security: bearer,
  request: {
    params: BookingParamsSchema,
    body: {
      content: { "multipart/form-data": { schema: BookingFileUploadSchema } },
      required: true,
    },
  },
  responses: {
    201: { content: json(BookingSchema), description: "Reserva con el fichero añadido" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: idConflict,
    413: { content: errorContent, description: "FILE_TOO_LARGE: más de 10 MB" },
    415: {
      content: errorContent,
      description: "UNSUPPORTED_FILE_TYPE: solo JPEG, PNG y PDF (se comprueba la cabecera real)",
    },
    422: { content: errorContent, description: "TOO_MANY_FILES: más de 5 ficheros" },
  },
});

export const getBookingFileRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros/{fileId}",
  security: bearer,
  request: { params: BookingFileParamsSchema },
  responses: {
    200: {
      content: {
        "image/jpeg": { schema: z.string().openapi({ format: "binary" }) },
        "image/png": { schema: z.string().openapi({ format: "binary" }) },
        "application/pdf": { schema: z.string().openapi({ format: "binary" }) },
      },
      description:
        "El fichero. Cache-Control: private, max-age=31536000, immutable; ETag igual al id",
    },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const deleteBookingFileRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros/{fileId}",
  security: bearer,
  request: { params: BookingFileParamsSchema },
  responses: {
    204: { description: "Fichero eliminado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

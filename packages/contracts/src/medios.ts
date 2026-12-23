import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

// Topes: los aplica la API, no zod.
export const PHOTO_MAX_BYTES = 1_048_576;
export const THUMB_MAX_BYTES = 102_400;
export const TRIP_MAX_PHOTOS = 1000;
export const PHOTO_LIST_DEFAULT_LIMIT = 100;
export const PHOTO_LIST_MAX_LIMIT = 200;
/** Lado mayor que se acepta (el tope de un JPEG): más daría un número que no cabe en la base. */
export const PHOTO_MAX_SIDE = 65_535;

// Hora local de la cámara, sin zona.
const TakenAtSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/);
const imageFile = z.instanceof(File).openapi({ type: "string", format: "binary" });

export const PhotoSchema = z
  .object({
    id: z.uuid(),
    tripId: z.uuid(),
    dayNumber: z.number().int().min(1).nullable(),
    stopId: z.uuid().nullable(),
    takenAt: TakenAtSchema.nullable(),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    uploadedBy: z.object({ name: z.string() }).nullable(),
    mine: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("Photo");
export type Photo = z.infer<typeof PhotoSchema>;

export const PhotoListSchema = z
  .object({ photos: z.array(PhotoSchema), nextCursor: z.string().nullable() })
  .openapi("PhotoList");
export type PhotoList = z.infer<typeof PhotoListSchema>;

export const PhotoListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(PHOTO_LIST_MAX_LIMIT).default(PHOTO_LIST_DEFAULT_LIMIT),
});

// Campos del formulario multipart: llegan como texto, por eso los números se coaccionan.
export const PhotoUploadSchema = z
  .object({
    id: z.uuid(),
    takenAt: TakenAtSchema.optional(),
    dayNumber: z.coerce.number().int().min(1).optional(),
    stopId: z.uuid().optional(),
    width: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    height: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    image: imageFile,
    thumb: imageFile,
  })
  .openapi("PhotoUpload");

export const PhotoUpdateSchema = z
  .object({
    dayNumber: z.number().int().min(1).nullable(),
    stopId: z.uuid().nullable(),
  })
  .openapi("PhotoUpdate");
export type PhotoUpdate = z.infer<typeof PhotoUpdateSchema>;

const TripParamsSchema = z.object({ tripId: z.uuid() });
const PhotoParamsSchema = z.object({ tripId: z.uuid(), photoId: z.uuid() });

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const forbidden = { content: errorContent, description: "Miembro sin permiso" };
const notFound = { content: errorContent, description: "No existe o no eres miembro" };
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const jpeg = { "image/jpeg": { schema: z.string().openapi({ format: "binary" }) } };
const cacheNote = "Cache-Control: private, max-age=31536000, immutable; ETag igual al id";

export const listPhotosRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/fotos",
  security: bearer,
  request: { params: TripParamsSchema, query: PhotoListQuerySchema },
  responses: {
    200: {
      content: json(PhotoListSchema),
      description: "Fotos por takenAt (nulos al final) y luego id, con cursor",
    },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const uploadPhotoRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/fotos",
  security: bearer,
  request: {
    params: TripParamsSchema,
    body: { content: { "multipart/form-data": { schema: PhotoUploadSchema } }, required: true },
  },
  responses: {
    201: { content: json(PhotoSchema), description: "Foto subida (o ya subida con ese id)" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: {
      content: errorContent,
      description: "ID_CONFLICT: el id ya existe con otro contenido, otro autor u otro viaje",
    },
    413: {
      content: errorContent,
      description: "FILE_TOO_LARGE: foto de más de 1 MB o miniatura de más de 100 KB",
    },
    415: {
      content: errorContent,
      description: "UNSUPPORTED_FILE_TYPE: solo JPEG (se comprueba la cabecera real)",
    },
    422: {
      content: errorContent,
      description:
        "TOO_MANY_PHOTOS (más de 1.000 por viaje) o PHOTO_HAS_METADATA (segmento APP1 Exif o XMP, o APP13 IPTC)",
    },
  },
});

export const getPhotoImageRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/fotos/{photoId}/imagen",
  security: bearer,
  request: { params: PhotoParamsSchema },
  responses: {
    200: { content: jpeg, description: `La foto. ${cacheNote}` },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const getPhotoThumbRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/fotos/{photoId}/miniatura",
  security: bearer,
  request: { params: PhotoParamsSchema },
  responses: {
    200: { content: jpeg, description: `La miniatura. ${cacheNote}` },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const updatePhotoRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}/fotos/{photoId}",
  security: bearer,
  request: {
    params: PhotoParamsSchema,
    body: { content: json(PhotoUpdateSchema), required: true },
  },
  responses: {
    200: { content: json(PhotoSchema), description: "Foto recolocada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const deletePhotoRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/fotos/{photoId}",
  security: bearer,
  request: { params: PhotoParamsSchema },
  responses: {
    204: { description: "Foto eliminada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

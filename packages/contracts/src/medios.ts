import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

// Topes: los aplica la API, no zod.
export const PHOTO_MAX_BYTES = 1_048_576;
export const THUMB_MAX_BYTES = 102_400;
export const TRIP_MAX_PHOTOS = 1000;
export const VIDEO_MAX_BYTES = 52_428_800;
export const VIDEO_MAX_SECONDS = 30;
export const PLAN_STOP_MAX_PHOTOS = 12;
export const MEMORY_NOTE_MAX = 500;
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
    /** De un recuerdo «Solo tú»: únicamente lo ve su autor. */
    private: z.boolean(),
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

/** Cómo se colocó una foto en su parada: por la ubicación del móvil, por la hora o a mano. */
export const PHOTO_PLACED_BY = ["gps", "time", "manual"] as const;

// Campos del formulario multipart: llegan como texto, por eso los números se coaccionan.
export const PhotoUploadSchema = z
  .object({
    id: z.uuid(),
    takenAt: TakenAtSchema.optional(),
    dayNumber: z.coerce.number().int().min(1).optional(),
    stopId: z.uuid().optional(),
    memoryId: z.uuid().optional(),
    // Cómo se colocó en la parada (spec 6b §2.4.3). Nunca se mandan ni se guardan coordenadas, y
    // la foto no lo devuelve. Sin él, como las de antes de la 6b: cuenta como «a mano».
    placedBy: z.enum(PHOTO_PLACED_BY).optional(),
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

// --- Fase 6a: vídeos, recuerdos y diario ---------------------------------------------------------

const binary = z.string().openapi({ format: "binary" });
const mp4 = { "video/mp4": { schema: binary } };
const videoBody = { "video/mp4": { schema: binary }, "video/quicktime": { schema: binary } };
const VideoParamsSchema = z.object({ tripId: z.uuid(), videoId: z.uuid() });
const MemoryParamsSchema = z.object({ tripId: z.uuid(), memoryId: z.uuid() });
const videoCacheNote =
  "Admite Range (206 con Content-Range, Accept-Ranges: bytes), nosniff; Cache-Control: private, max-age=31536000, immutable";

export const VideoSchema = z
  .object({
    id: z.uuid(),
    tripId: z.uuid(),
    memoryId: z.uuid().nullable(),
    /** `false` hasta que el vídeo llega por `PUT .../video`; mientras, solo lo ve quien lo subió. */
    ready: z.boolean(),
    dayNumber: z.number().int().min(1).nullable(),
    stopId: z.uuid().nullable(),
    takenAt: TakenAtSchema.nullable(),
    durationSeconds: z
      .number()
      .min(0)
      .max(VIDEO_MAX_SECONDS + 0.5),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    uploadedBy: z.object({ name: z.string() }).nullable(),
    mine: z.boolean(),
    /** De un recuerdo «Solo tú»: únicamente lo ve su autor. */
    private: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("Video");
export type Video = z.infer<typeof VideoSchema>;

export const VideoListSchema = z
  .object({ videos: z.array(VideoSchema), nextCursor: z.string().nullable() })
  .openapi("VideoList");
export type VideoList = z.infer<typeof VideoListSchema>;

export const VideoUploadSchema = z
  .object({
    id: z.uuid(),
    memoryId: z.uuid().optional(),
    dayNumber: z.coerce.number().int().min(1).optional(),
    stopId: z.uuid().optional(),
    takenAt: TakenAtSchema.optional(),
    durationSeconds: z.coerce
      .number()
      .min(0)
      .max(VIDEO_MAX_SECONDS + 0.5),
    width: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    height: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    poster: imageFile,
  })
  .openapi("VideoUpload");

export const MEMORY_VISIBILITIES = ["group", "private"] as const;

export const MemorySchema = z
  .object({
    id: z.uuid(),
    tripId: z.uuid(),
    note: z.string().max(MEMORY_NOTE_MAX).nullable(),
    dayNumber: z.number().int().min(1),
    stopId: z.uuid().nullable(),
    visibility: z.enum(MEMORY_VISIBILITIES),
    author: z.object({ name: z.string() }).nullable(),
    mine: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("Memory");
export type Memory = z.infer<typeof MemorySchema>;

export const MemoryCreateSchema = z
  .object({
    id: z.uuid(),
    note: z.string().trim().max(MEMORY_NOTE_MAX).nullable(),
    dayNumber: z.number().int().min(1),
    stopId: z.uuid().nullable(),
    visibility: z.enum(MEMORY_VISIBILITIES),
  })
  .openapi("MemoryCreate");
export type MemoryCreate = z.infer<typeof MemoryCreateSchema>;

export const MemoryPatchSchema = MemoryCreateSchema.omit({ id: true })
  .partial()
  .openapi("MemoryPatch");
export type MemoryPatch = z.infer<typeof MemoryPatchSchema>;

export const DiaryMediaSchema = z.union([
  z.object({ kind: z.literal("photo"), photo: PhotoSchema }),
  z.object({ kind: z.literal("video"), video: VideoSchema }),
]);

export const DiaryEntrySchema = z
  .object({
    // `union` y no `.nullable()`: así el cliente generado no lo cruza con `Record<string, never>`.
    memory: z.union([MemorySchema, z.null()]),
    author: z.object({ name: z.string() }).nullable(),
    media: z.array(DiaryMediaSchema),
    dayNumber: z.number().int().min(1).nullable(),
    stopId: z.uuid().nullable(),
    at: z.iso.datetime(),
  })
  .openapi("DiaryEntry");
export type DiaryEntry = z.infer<typeof DiaryEntrySchema>;

export const DiaryListSchema = z
  .object({ entries: z.array(DiaryEntrySchema), nextCursor: z.string().nullable() })
  .openapi("DiaryList");

export const DiaryQuerySchema = z.object({
  dayNumber: z.coerce.number().int().min(1).optional(),
  cursor: z.string().min(1).optional(),
});

export const StopMediaListSchema = z
  .object({
    stops: z.array(
      z.object({
        stopId: z.uuid(),
        photos: z.array(PhotoSchema),
        videos: z.array(VideoSchema),
      }),
    ),
  })
  .openapi("StopMediaList");

export const uploadVideoRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/videos",
  security: bearer,
  request: {
    params: TripParamsSchema,
    body: { content: { "multipart/form-data": { schema: VideoUploadSchema } }, required: true },
  },
  responses: {
    201: {
      content: json(VideoSchema),
      description:
        "Paso 1 de 2: metadatos y portada; el vídeo queda pendiente (ready: false) hasta el PUT. Repetir con el mismo id y lo mismo devuelve lo guardado",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT" },
    413: { content: errorContent, description: "FILE_TOO_LARGE: portada de más de 100 KB" },
    415: { content: errorContent, description: "UNSUPPORTED_FILE_TYPE: la portada es JPEG" },
    422: { content: errorContent, description: "PHOTO_HAS_METADATA en la portada" },
  },
});

export const putVideoRoute = createRoute({
  method: "put",
  path: "/v1/viajes/{tripId}/videos/{videoId}/video",
  security: bearer,
  request: {
    params: VideoParamsSchema,
    body: { content: videoBody, required: true },
  },
  responses: {
    200: { content: json(VideoSchema), description: "Paso 2 de 2: vídeo guardado (ready: true)" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: {
      content: errorContent,
      description: "No existe, no eres miembro o no lo subiste tú (pendiente)",
    },
    409: { content: errorContent, description: "ID_CONFLICT: el vídeo ya está subido" },
    413: { content: errorContent, description: "FILE_TOO_LARGE: más de 50 MB" },
    415: {
      content: errorContent,
      description: "UNSUPPORTED_FILE_TYPE: solo MP4 o MOV (ftyp real)",
    },
    422: { content: errorContent, description: "VIDEO_TOO_LONG: más de 30,5 s según mvhd" },
  },
});

export const getVideoRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/videos/{videoId}/video",
  security: bearer,
  request: { params: VideoParamsSchema },
  responses: {
    200: { content: mp4, description: `El vídeo. ${videoCacheNote}` },
    206: { content: mp4, description: "Rango del vídeo" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    416: {
      content: errorContent,
      description: "Rango no satisfacible (Content-Range: bytes */<total>)",
    },
  },
});

export const getVideoPosterRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/videos/{videoId}/portada",
  security: bearer,
  request: { params: VideoParamsSchema },
  responses: {
    200: { content: jpeg, description: `La portada. ${cacheNote}` },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const deleteVideoRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/videos/{videoId}",
  security: bearer,
  request: { params: VideoParamsSchema },
  responses: {
    204: { description: "Vídeo eliminado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const listVideosRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/videos",
  security: bearer,
  // La misma paginación que las fotos.
  request: { params: TripParamsSchema, query: PhotoListQuerySchema },
  responses: {
    200: {
      content: json(VideoListSchema),
      description: "Vídeos listos por takenAt (nulos al final) y luego id, con cursor",
    },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const updateVideoRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}/videos/{videoId}",
  security: bearer,
  request: {
    params: VideoParamsSchema,
    body: { content: json(PhotoUpdateSchema), required: true },
  },
  responses: {
    200: { content: json(VideoSchema), description: "Vídeo recolocado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const createMemoryRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/recuerdos",
  security: bearer,
  request: {
    params: TripParamsSchema,
    body: { content: json(MemoryCreateSchema), required: true },
  },
  responses: {
    201: { content: json(MemorySchema), description: "Recuerdo creado (o ya creado con ese id)" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT" },
  },
});

export const updateMemoryRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}/recuerdos/{memoryId}",
  security: bearer,
  request: {
    params: MemoryParamsSchema,
    body: { content: json(MemoryPatchSchema), required: true },
  },
  responses: {
    200: { content: json(MemorySchema), description: "Recuerdo actualizado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const deleteMemoryRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/recuerdos/{memoryId}",
  security: bearer,
  request: { params: MemoryParamsSchema },
  responses: {
    204: { description: "Recuerdo eliminado con sus fotos y vídeo" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const getDiaryRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/diario",
  security: bearer,
  request: { params: TripParamsSchema, query: DiaryQuerySchema },
  responses: {
    200: {
      content: json(DiaryListSchema),
      description: "Entradas del diario; los recuerdos private solo salen a su autor",
    },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const listStopMediaRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/medios-por-parada",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(StopMediaListSchema), description: "Fotos y vídeos por parada" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { PHOTO_MAX_SIDE } from "./medios.js";

// --- Reseñas ------------------------------------------------------------------------------------

/** Etiquetas de «¿Qué destacarías?», en este orden (spec §2.2.3). */
export const REVIEW_TAGS = [
  "exact_times",
  "current_prices",
  "easy_to_follow",
  "well_chosen",
  "unrealistic",
] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];

/** Tope de fotos de una reseña; ningún vídeo. */
export const REVIEW_MAX_MEDIA = 6;
/** Tope del texto de una reseña, en texto plano. */
export const REVIEW_TEXT_MAX = 1000;
export const REVIEW_LIST_DEFAULT_LIMIT = 20;
export const REVIEW_LIST_MAX_LIMIT = 50;

/** Personas en una foto de reseña, como en las de los planes (6c). */
export const REVIEW_PEOPLE = ["none", "blurred", "permission"] as const;

/** Por qué alguien no puede escribir una reseña de un plan. */
export const REVIEW_DENIAL_REASONS = [
  "no_session",
  "not_traveled",
  "not_started",
  "author",
  "already",
] as const;

export const ReviewTagSchema = z.enum(REVIEW_TAGS).openapi("ReviewTag");

/**
 * Enlace a la página de una persona: `username` solo si tiene «Perfil público» encendido; si no,
 * `null`, y la página se abre por `profileId` (nunca sale el `@usuario` de quien no lo encendió).
 */
export const ProfileLinkSchema = z
  .object({ username: z.string().nullable(), profileId: z.uuid() })
  .openapi("ProfileLink");
export type ProfileLink = z.infer<typeof ProfileLinkSchema>;

/** Foto de una reseña: se sirve en `/v1/resenas/{reviewId}/fotos/{id}/{main|preview}`. */
export const ReviewMediaSchema = z
  .object({
    id: z.uuid(),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
  })
  .openapi("ReviewMedia");
export type ReviewMedia = z.infer<typeof ReviewMediaSchema>;

export const ReviewSchema = z
  .object({
    id: z.uuid(),
    planId: z.uuid(),
    author: z
      .object({ name: z.string(), profileLink: ProfileLinkSchema.nullable() })
      .openapi("ReviewAuthor"),
    stars: z.number().int().min(1).max(5),
    tags: z.array(ReviewTagSchema),
    text: z.string().nullable(),
    media: z.array(ReviewMediaSchema),
    /** Mes y año del viaje con el que se usó el plan (`YYYY-MM`, el de su inicio). */
    tripMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    edited: z.boolean(),
    mine: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("Review");
export type Review = z.infer<typeof ReviewSchema>;

const Count = z.number().int().min(0);

/** Nota del plan: media sin redondear (la app la muestra con 1 decimal) y barras de 5 a 1. */
export const RatingSummarySchema = z
  .object({
    average: z.number().min(1).max(5).nullable(),
    count: Count,
    histogram: z.object({ "1": Count, "2": Count, "3": Count, "4": Count, "5": Count }),
  })
  .openapi("RatingSummary");
export type RatingSummary = z.infer<typeof RatingSummarySchema>;

export const ReviewPermissionSchema = z
  .object({
    allowed: z.boolean(),
    reason: z.enum(REVIEW_DENIAL_REASONS).nullable(),
    /** El viaje con el que se reseñaría (el primero que vale), solo si `allowed`. */
    trip: z
      .object({ tripId: z.uuid(), startDate: z.iso.date(), endDate: z.iso.date() })
      .nullable()
      .openapi("ReviewTrip"),
    /** Mi reseña visible de este plan, si la tengo. */
    myReviewId: z.uuid().nullable(),
  })
  .openapi("ReviewPermission");
export type ReviewPermission = z.infer<typeof ReviewPermissionSchema>;

export const ReviewListQuerySchema = z.object({
  filter: z.enum(["all", "photos"]).default("all"),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(REVIEW_LIST_MAX_LIMIT)
    .default(REVIEW_LIST_DEFAULT_LIMIT),
  cursor: z.string().min(1).max(200).optional(),
});

export const ReviewListSchema = z
  .object({
    summary: RatingSummarySchema,
    permission: ReviewPermissionSchema,
    reviews: z.array(ReviewSchema),
    nextCursor: z.string().nullable(),
  })
  .openapi("ReviewList");
export type ReviewList = z.infer<typeof ReviewListSchema>;

/**
 * Una foto de la reseña: una del álbum del viaje con el que se usó el plan (se copia), o una subida
 * antes con `uploadReviewPhotoRoute`. Al editar, `upload` con el id de una foto que ya tiene la
 * reseña la conserva.
 */
export const ReviewMediaInputSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("trip"),
      photoId: z.uuid(),
      people: z.enum(["none", "permission"]),
    }),
    z.object({ kind: z.literal("upload"), mediaId: z.uuid() }),
  ])
  .openapi("ReviewMediaInput");
export type ReviewMediaInput = z.infer<typeof ReviewMediaInputSchema>;

export const ReviewContentSchema = z
  .object({
    stars: z.number().int().min(1).max(5),
    tags: z.array(ReviewTagSchema).max(REVIEW_TAGS.length),
    // Se mide sin los espacios de los lados, como lo guarda la API.
    text: z.string().trim().max(REVIEW_TEXT_MAX).nullable(),
    media: z.array(ReviewMediaInputSchema).max(REVIEW_MAX_MEDIA),
  })
  .openapi("ReviewContent");
export type ReviewContent = z.infer<typeof ReviewContentSchema>;

export const CreateReviewInputSchema = ReviewContentSchema.extend({ tripId: z.uuid() }).openapi(
  "CreateReviewInput",
);
export type CreateReviewInput = z.infer<typeof CreateReviewInputSchema>;

const photoFile = z.instanceof(File).openapi({ type: "string", format: "binary" });
/** La foto sin metadatos y su miniatura, como las fotos difuminadas de un plan. */
export const ReviewPhotoUploadSchema = z
  .object({
    id: z.uuid(),
    width: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    height: z.coerce.number().int().min(1).max(PHOTO_MAX_SIDE),
    people: z.enum(REVIEW_PEOPLE),
    image: photoFile,
    thumb: photoFile,
  })
  .openapi("ReviewPhotoUpload");
export const ReviewPhotoResultSchema = z.object({ mediaId: z.uuid() }).openapi("ReviewPhotoResult");

// --- Creadores ocultos ----------------------------------------------------------------------------

export const HiddenCreatorListSchema = z
  .object({ creators: z.array(z.object({ profileId: z.uuid(), name: z.string() })) })
  .openapi("HiddenCreatorList");

// --- Rutas ----------------------------------------------------------------------------------------

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const notFound = { content: errorContent, description: "No existe o no puedes verlo" };
const rateLimited = { content: errorContent, description: "RATE_LIMITED" };
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });
const binary = z.string().openapi({ format: "binary" });
const PlanParamsSchema = z.object({ planId: z.uuid() });
const ReviewParamsSchema = z.object({ reviewId: z.uuid() });
const ProfileParamsSchema = z.object({ profileId: z.uuid() });

// Pública: sin `security`, el documento no exige sesión; con una válida se sabe si puedo reseñar.
export const listReviewsRoute = createRoute({
  method: "get",
  path: "/v1/planes/{planId}/resenas",
  request: { params: PlanParamsSchema, query: ReviewListQuerySchema },
  responses: {
    200: {
      content: json(ReviewListSchema),
      description: "Nota, si puedo reseñar y las reseñas, de la más reciente a la más antigua",
    },
    400: invalid,
    404: notFound,
    429: rateLimited,
  },
});

export const uploadReviewPhotoRoute = createRoute({
  method: "post",
  path: "/v1/planes/{planId}/resenas/fotos",
  security: bearer,
  request: {
    params: PlanParamsSchema,
    body: {
      content: { "multipart/form-data": { schema: ReviewPhotoUploadSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      content: json(ReviewPhotoResultSchema),
      description: "Foto subida: queda pendiente 24 h, solo para quien la subió",
    },
    400: invalid,
    401: unauthenticated,
    403: { content: errorContent, description: "REVIEW_NOT_ALLOWED" },
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT" },
    413: { content: errorContent, description: "FILE_TOO_LARGE" },
    415: { content: errorContent, description: "UNSUPPORTED_FILE_TYPE" },
    422: { content: errorContent, description: "PHOTO_HAS_METADATA" },
    429: rateLimited,
  },
});

export const createReviewRoute = createRoute({
  method: "post",
  path: "/v1/planes/{planId}/resenas",
  security: bearer,
  request: { params: PlanParamsSchema, body: body(CreateReviewInputSchema) },
  responses: {
    201: { content: json(ReviewSchema), description: "Reseña publicada" },
    400: invalid,
    401: unauthenticated,
    403: { content: errorContent, description: "REVIEW_NOT_ALLOWED" },
    404: notFound,
    409: {
      content: errorContent,
      description: "ALREADY_REVIEWED o REVIEW_MEDIA_MISSING (details.mediaIds)",
    },
    429: rateLimited,
  },
});

export const updateReviewRoute = createRoute({
  method: "patch",
  path: "/v1/resenas/{reviewId}",
  security: bearer,
  request: { params: ReviewParamsSchema, body: body(ReviewContentSchema) },
  responses: {
    200: { content: json(ReviewSchema), description: "Reseña editada" },
    400: invalid,
    401: unauthenticated,
    404: { content: errorContent, description: "No existe, no es mía o está oculta" },
    409: { content: errorContent, description: "REVIEW_MEDIA_MISSING (details.mediaIds)" },
    429: rateLimited,
  },
});

export const deleteReviewRoute = createRoute({
  method: "delete",
  path: "/v1/resenas/{reviewId}",
  security: bearer,
  request: { params: ReviewParamsSchema },
  responses: {
    204: { description: "Reseña borrada" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const getReviewMediaRoute = createRoute({
  method: "get",
  path: "/v1/resenas/{reviewId}/fotos/{mediaId}/{variant}",
  request: {
    params: z.object({
      reviewId: z.uuid(),
      mediaId: z.uuid(),
      variant: z.enum(["main", "preview"]),
    }),
  },
  responses: {
    200: {
      content: { "image/jpeg": { schema: binary } },
      description: "Foto o miniatura, sin sesión mientras la reseña sea visible",
    },
    400: invalid,
    404: notFound,
  },
});

export const listHiddenCreatorsRoute = createRoute({
  method: "get",
  path: "/v1/creadores-ocultos",
  security: bearer,
  responses: {
    200: { content: json(HiddenCreatorListSchema), description: "Creadores que he ocultado" },
    401: unauthenticated,
  },
});

export const hideCreatorRoute = createRoute({
  method: "put",
  path: "/v1/creadores-ocultos/{profileId}",
  security: bearer,
  request: { params: ProfileParamsSchema },
  responses: {
    204: { description: "Creador oculto (idempotente)" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const unhideCreatorRoute = createRoute({
  method: "delete",
  path: "/v1/creadores-ocultos/{profileId}",
  security: bearer,
  request: { params: ProfileParamsSchema },
  responses: {
    204: { description: "Creador visible otra vez (idempotente)" },
    400: invalid,
    401: unauthenticated,
  },
});

/** Las tres rutas de «Creadores ocultos». */
export const hiddenCreatorsRoutes = {
  list: listHiddenCreatorsRoute,
  hide: hideCreatorRoute,
  unhide: unhideCreatorRoute,
} as const;

import { createRoute, z } from "@hono/zod-openapi";
import { ProfileLinkSchema } from "./comunidad.js";
import { ErrorResponseSchema } from "./errors.js";

// Valores de `contenido/planes/plan.schema.json` (rama contenido-planes): si difieren del plan, manda el esquema.
export const PLAN_CATEGORIES = [
  "escapadas",
  "gastronomia",
  "naturaleza",
  "cultura",
  "a-pie",
  "familia",
] as const;
export const PLAN_PACES = ["tranquilo", "medio", "intenso"] as const;
export const PRICE_LEVELS = ["gratis", "€", "€€", "€€€"] as const;
// `removed`: retirado por moderación. Su autor no lo puede volver a mostrar; vuelve con una versión
// nueva aprobada.
export const PLAN_STATUSES = [
  "draft",
  "in_review",
  "published",
  "rejected",
  "hidden",
  "removed",
] as const;
export const PLAN_LIST_ORDERS = ["relevance", "best_rated"] as const;
export const REJECTION_REASONS = [
  "missing_prices",
  "photos_not_own",
  "personal_data",
  "copied_content",
  "offensive",
  "other",
] as const;
export const TRAVEL_MODES = [
  "a pie",
  "metro",
  "bus",
  "tranvia",
  "tren",
  "taxi",
  "barco",
  "bici",
] as const;
export const EXCURSION_MODES = ["tren", "bus", "barco", "metro"] as const;
export const PLAN_DURATIONS = ["1", "2", "3", "4+"] as const;
export const PLAN_AUTHOR_KINDS = ["app", "profile"] as const;
export const PEOPLE_MODES = ["none", "blurred", "permission"] as const;
export const PLAN_LIST_DEFAULT_LIMIT = 20;
export const PLAN_LIST_MAX_LIMIT = 50;
export const PLAN_PUBLISH_CHECKBOX =
  "Confirmo que he estado en estos lugares y que las fotos son mías o de mi grupo de viaje, con su permiso.";

const DateSchema = z.iso.date();
const Text = (max: number, min = 0) => z.string().trim().min(min).max(max);
const TimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PlanCategorySchema = z.enum(PLAN_CATEGORIES).openapi("PlanCategory");
export const PlanPaceSchema = z.enum(PLAN_PACES).openapi("PlanPace");
export const PriceLevelSchema = z.enum(PRICE_LEVELS).openapi("PriceLevel");
export const PlanStatusSchema = z.enum(PLAN_STATUSES).openapi("PlanStatus");
export const RejectionReasonSchema = z.enum(REJECTION_REASONS).openapi("RejectionReason");

export const TravelToNextSchema = z
  .object({
    mode: z.enum(TRAVEL_MODES),
    minutes: z.number().int().min(1).max(120),
    // «Cómo llegar a la siguiente», escrito por el autor. Al guardar puede faltar.
    // Vacía es lo mismo que sin nota.
    note: Text(200)
      .nullable()
      .default(null)
      .transform((note) => note || null),
  })
  .openapi("PlanTravelToNext");

export const PlanExcursionSchema = z
  .object({
    destination: Text(60, 1),
    mode: z.enum(EXCURSION_MODES),
    minutesOneWay: z.number().int().min(15).max(120),
    why: Text(240, 1),
  })
  .openapi("PlanExcursion");

// Parada de las respuestas públicas: nunca lleva `sources`.
export const PlanStopSchema = z
  .object({
    id: z.uuid(),
    time: TimeSchema,
    durationMinutes: z.number().int().min(10).max(300),
    name: Text(120, 1),
    kind: Text(40),
    neighborhood: Text(80),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    priceLevel: PriceLevelSchema,
    isHiddenGem: z.boolean(),
    whatToDo: Text(800),
    tip: Text(400).nullable(),
    travelToNext: TravelToNextSchema.nullable(),
    // La misma parada en todas las versiones del plan: el id que tuvo cuando se creó. Las paradas
    // copiadas a un viaje y los lugares guardados se refieren a ella por este id.
    originStopId: z.uuid(),
  })
  .openapi("PlanStop");
export type PlanStop = z.infer<typeof PlanStopSchema>;

export const PlanDaySchema = z
  .object({
    day: z.number().int().min(1),
    title: Text(90),
    excursion: PlanExcursionSchema.nullable(),
    stops: z.array(PlanStopSchema),
  })
  .openapi("PlanDay");
export type PlanDay = z.infer<typeof PlanDaySchema>;

export const PlanMediaSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["photo", "video"]),
    stopId: z.uuid().nullable(),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    durationSeconds: z.number().min(0).nullable(),
    position: z.number().int().min(0),
  })
  .openapi("PlanMedia");
export type PlanMedia = z.infer<typeof PlanMediaSchema>;

/** Nota de un plan: media sin redondear (la app la muestra con 1 decimal), `null` sin reseñas. */
export const PlanRatingSchema = z
  .object({ average: z.number().min(1).max(5).nullable(), count: z.number().int().min(0) })
  .openapi("PlanRating");
export type PlanRating = z.infer<typeof PlanRatingSchema>;

export const PlanSummarySchema = z
  .object({
    id: z.uuid(),
    title: Text(90),
    city: z.string(),
    country: z.string(),
    days: z.number().int().min(1),
    stops: z.number().int().min(0),
    categories: z.array(PlanCategorySchema),
    author: z.object({
      kind: z.enum(PLAN_AUTHOR_KINDS),
      name: z.string(),
      // La página del autor: `@usuario` solo con «Perfil público»; si no, su `profileId`. `null`
      // en los planes de la app y si la cuenta se borró.
      profileLink: ProfileLinkSchema.nullable(),
    }),
    uses: z.number().int().min(0),
    cover: PlanMediaSchema.nullable().openapi("PlanCover"),
    featured: z.boolean(),
    // «Plan probado»: la insignia que concede la revisión.
    verified: z.boolean(),
    rating: PlanRatingSchema,
  })
  .openapi("PlanSummary");
export type PlanSummary = z.infer<typeof PlanSummarySchema>;

export const PlanSchema = PlanSummarySchema.extend({
  version: z.number().int().min(1),
  summary: Text(600),
  forWhom: Text(300),
  pace: PlanPaceSchema,
  bestTime: Text(300),
  budgetPerDayEur: z.number().int().min(0).nullable(),
  tips: z.array(Text(300)).max(8),
  checkedOn: DateSchema.nullable(),
  timeZone: z.string().min(1),
  itinerary: z.array(PlanDaySchema),
  media: z.array(PlanMediaSchema),
  hiddenByAuthor: z.boolean(),
  saved: z.boolean(),
}).openapi("Plan");
export type Plan = z.infer<typeof PlanSchema>;

export const PlanListSchema = z
  .object({ plans: z.array(PlanSummarySchema), nextCursor: z.string().nullable() })
  .openapi("PlanList");

export const PlanListQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  // `best_rated`: «Mejor valorados». Sin él, por relevancia (o por usos sin `q`).
  order: z.enum(PLAN_LIST_ORDERS).optional(),
  // Solo los planes con «Plan probado».
  verified: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  // «Valoración de 4,5 o más»: nota igual o mayor, con al menos una reseña.
  minRating: z.coerce.number().min(1).max(5).optional(),
  categoria: PlanCategorySchema.optional(),
  duracion: z.enum(PLAN_DURATIONS).optional(),
  destacados: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(PLAN_LIST_MAX_LIMIT).default(PLAN_LIST_DEFAULT_LIMIT),
});

// --- Usar un plan -----------------------------------------------------------------------------

export const UsePlanInputSchema = z
  .object({
    trip: z.union([z.object({ tripId: z.uuid() }), z.object({ arrivalDate: DateSchema })]),
    startDay: z.number().int().min(1),
  })
  .openapi("UsePlanInput");
export type UsePlanInput = z.infer<typeof UsePlanInputSchema>;

export const UsePlanResultSchema = z.object({ tripId: z.uuid() }).openapi("UsePlanResult");

export const UsePlanOptionsSchema = z
  .object({
    trips: z.array(
      z.object({
        tripId: z.uuid(),
        name: z.string(),
        days: z.number().int().min(1),
        startDays: z.array(z.number().int().min(1)),
        destinationMismatch: z.boolean(),
      }),
    ),
  })
  .openapi("UsePlanOptions");

export const AddToMyDayInputSchema = z
  .object({ tripId: z.uuid(), dayNumber: z.number().int().min(1) })
  .openapi("AddToMyDayInput");

// --- Creador: borradores ----------------------------------------------------------------------

export const RejectionSchema = z
  .object({
    reasons: z.array(
      z.object({
        reason: RejectionReasonSchema,
        stopIds: z.array(z.uuid()).optional(),
        mediaIds: z.array(z.uuid()).optional(),
        // La parada de cada medio marcado (null si no tiene o ya no está en la versión).
        media: z.array(z.object({ mediaId: z.uuid(), stopId: z.uuid().nullable() })).optional(),
      }),
    ),
    note: Text(500).nullable(),
    at: z.iso.datetime(),
  })
  .openapi("Rejection");
export type Rejection = z.infer<typeof RejectionSchema>;

export const MyPlanSchema = PlanSummarySchema.extend({
  status: PlanStatusSchema,
  draftStep: z.number().int().min(1).max(4).nullable(),
  rejection: RejectionSchema.nullable(),
  publishedVersion: z.number().int().min(1).nullable(),
  hasDraftVersion: z.boolean(),
  // El viaje del que sale: solo en la lista de mis planes; en lo demás, null.
  sourceTripId: z.uuid().nullable(),
  // Cuándo lo ocultó su autor; null si no está oculto.
  hiddenAt: z.iso.datetime().nullable(),
  // Por qué y cuándo lo retiró la moderación; null si no está retirado. Nunca dice quién denunció.
  removal: z.object({ reason: z.string(), at: z.iso.datetime() }).nullable(),
}).openapi("MyPlan");
export type MyPlan = z.infer<typeof MyPlanSchema>;

export const MyPlanListSchema = z.object({ plans: z.array(MyPlanSchema) }).openapi("MyPlanList");

export const DraftBudgetSchema = z
  .object({ perPersonPerDayEur: z.number().int().min(0).nullable() })
  .openapi("PlanDraftBudget");

// El borrador es tolerante: las reglas de enviar a revisión viven en el caso de uso.
export const DraftDetailsSchema = z
  .object({
    title: Text(90),
    summary: Text(600),
    categories: z.array(PlanCategorySchema).max(PLAN_CATEGORIES.length),
    forWhom: Text(300),
    pace: PlanPaceSchema.nullable(),
    bestTime: Text(300),
    budgetPerDayEur: z.number().int().min(0).nullable(),
    tips: z.array(Text(300)).max(8),
  })
  .openapi("PlanDraftDetails");

export const DraftStopSchema = z
  .object({
    id: z.uuid(),
    time: TimeSchema.nullable(),
    durationMinutes: z.number().int().min(10).max(300).nullable(),
    name: Text(120),
    kind: Text(40),
    neighborhood: Text(80),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    priceLevel: PriceLevelSchema.nullable(),
    isHiddenGem: z.boolean(),
    whatToDo: Text(800),
    tip: Text(400).nullable(),
    travelToNext: TravelToNextSchema.nullable(),
    sources: z.array(z.url()),
    // La parada del viaje de la que sale. Solo en las respuestas del borrador (las ve su autor);
    // lo que se mande al guardar se ignora. Nunca en las respuestas públicas.
    sourceStopId: z.uuid().nullable().optional(),
  })
  .openapi("PlanDraftStop");
export type DraftStop = z.infer<typeof DraftStopSchema>;

export const DraftDaySchema = z
  .object({
    day: z.number().int().min(1),
    title: Text(90),
    excursion: PlanExcursionSchema.nullable(),
    stops: z.array(DraftStopSchema),
  })
  .openapi("PlanDraftDay");

export const DraftSelectionSchema = z
  .object({
    stopId: z.uuid(),
    source: z.union([
      z.object({ kind: z.literal("trip"), mediaId: z.uuid() }),
      z.object({ kind: z.literal("plan"), mediaId: z.uuid() }),
    ]),
    position: z.number().int().min(0),
    people: z.enum(PEOPLE_MODES),
    // El autor confirmó publicar algo de un recuerdo «Solo tú» (la app lo pregunta antes).
    privateConfirmed: z.boolean().optional(),
  })
  .openapi("DraftSelection");
export type DraftSelection = z.infer<typeof DraftSelectionSchema>;

export const DraftSchema = z
  .object({
    planId: z.uuid(),
    version: z.number().int().min(1),
    step: z.number().int().min(1).max(4),
    details: DraftDetailsSchema,
    itinerary: z.array(DraftDaySchema),
    selection: z.array(DraftSelectionSchema),
    peopleConfirmed: z.boolean(),
    // El autor ha tocado el resumen o las categorías: la app no vuelve a proponerlos aunque estén
    // vacíos. Al guardar, si no llegan, se conserva lo que había.
    summaryTouched: z.boolean().optional(),
    categoriesTouched: z.boolean().optional(),
    // «Solicitar la insignia "Plan probado"» en esta versión. Las respuestas lo llevan siempre; al
    // guardar, si no llega, se conserva lo que había.
    badgeRequested: z.boolean().optional(),
    // Cuándo se guardó por última vez. Solo en las respuestas: se manda en `If-Match` al guardar.
    updatedAt: z.iso.datetime().optional(),
    // El destino del viaje. Solo en las respuestas del borrador.
    city: z.string().optional(),
    // De qué foto del viaje sale cada copia difuminada. Solo en las respuestas del borrador.
    blurredCopies: z.array(z.object({ mediaId: z.uuid(), blurredFrom: z.uuid() })).optional(),
    // Las copias de fotos y vídeos del viaje que el plan ya tiene (las de la versión publicada,
    // que una versión nueva conserva): de cuál sale cada una. Solo en las respuestas del borrador.
    tripCopies: z
      .array(
        z.object({
          mediaId: z.uuid(),
          sourceMediaId: z.uuid(),
          kind: z.enum(["photo", "video"]),
          durationSeconds: z.number().min(0).nullable(),
        }),
      )
      .optional(),
  })
  .openapi("PlanDraft");
export type Draft = z.infer<typeof DraftSchema>;

export const DraftUpdateSchema = DraftSchema.omit({
  planId: true,
  version: true,
  city: true,
  blurredCopies: true,
  tripCopies: true,
  updatedAt: true,
}).openapi("PlanDraftUpdate");
export type DraftUpdate = z.infer<typeof DraftUpdateSchema>;

export const CreatePlanInputSchema = z.object({ tripId: z.uuid() }).openapi("CreatePlanInput");

const photoFile = z.instanceof(File).openapi({ type: "string", format: "binary" });
export const DraftPhotoUploadSchema = z
  .object({
    id: z.uuid(),
    stopId: z.uuid(),
    width: z.coerce.number().int().min(1).max(65_535),
    height: z.coerce.number().int().min(1).max(65_535),
    // La foto del viaje de la que sale la difuminada.
    blurredFrom: z.uuid().optional(),
    image: photoFile,
    thumb: photoFile,
  })
  .openapi("PlanDraftPhotoUpload");
export const DraftPhotoResultSchema = z.object({ mediaId: z.uuid() }).openapi("PlanDraftPhoto");

// `confirmed` es la casilla del paso 4: sin marcar no es un fallo de formato, es un plan que aún no se
// puede enviar (422 PLAN_NOT_SUBMITTABLE con `missing`), como el resto de reglas de enviar.
export const SubmitPlanInputSchema = z
  .object({ confirmed: z.boolean() })
  .openapi("SubmitPlanInput");
export type SubmitPlanInput = z.infer<typeof SubmitPlanInputSchema>;

// --- Revisión -----------------------------------------------------------------------------------

export const ReviewQueueSchema = z.object({ plans: z.array(MyPlanSchema) }).openapi("ReviewQueue");

/**
 * Las pruebas de «Plan probado» que ve la revisora (spec 6b §2.4.2): por parada, las fotos del viaje
 * de origen, las que tienen fecha del viaje y de su día y las colocadas por la ubicación del móvil;
 * por día, lo planeado (duraciones y traslados) frente a las horas del día.
 */
export const BadgeEvidenceSchema = z
  .object({
    stops: z.array(
      z.object({
        stopId: z.uuid(),
        name: z.string(),
        tripPhotos: z.number().int().min(0),
        datedInTrip: z.number().int().min(0),
        placedByGps: z.number().int().min(0),
      }),
    ),
    days: z.array(
      z.object({
        dayNumber: z.number().int().min(1),
        plannedMinutes: z.number().int().min(0),
        availableMinutes: z.number().int().min(0),
      }),
    ),
    summary: z.object({
      stopsWithEvidence: z.number().int().min(0),
      totalStops: z.number().int().min(0),
    }),
  })
  .openapi("BadgeEvidence");
export type BadgeEvidence = z.infer<typeof BadgeEvidenceSchema>;

// Sin `media` de partida: si no, el tipo generado cruza las dos listas y pierde `people`.
export const ReviewPlanSchema = PlanSchema.omit({ media: true })
  .extend({
    // Con cómo quedan las personas de cada foto: el revisor ve «con permiso» o «difuminada».
    media: z.array(
      PlanMediaSchema.extend({ people: z.enum(PEOPLE_MODES) }).openapi("ReviewPlanMedia"),
    ),
    selection: z.array(DraftSelectionSchema),
    // La insignia: si esta versión la pide, si el plan ya la tiene y las pruebas (null si no se pide
    // ni la tiene, o si el viaje de origen ya no existe).
    badge: z.object({
      requested: z.boolean(),
      current: z.boolean(),
      evidence: BadgeEvidenceSchema.nullable(),
    }),
  })
  .openapi("ReviewPlan");

export type ReviewPlan = z.infer<typeof ReviewPlanSchema>;

export const RejectInputSchema = z
  .object({
    reasons: z
      .array(
        z.object({
          reason: RejectionReasonSchema,
          stopIds: z.array(z.uuid()).optional(),
          mediaIds: z.array(z.uuid()).optional(),
        }),
      )
      .min(1),
    note: Text(500).nullable(),
  })
  .openapi("RejectInput");
export type RejectInput = z.infer<typeof RejectInputSchema>;

// Si la versión pidió la insignia, `badge` es obligatorio. Negarla pide un motivo.
export const ApprovePlanInputSchema = z
  .object({
    badge: z.object({ grant: z.boolean(), reason: Text(500).nullable() }).optional(),
  })
  .openapi("ApprovePlanInput");
export type ApprovePlanInput = z.infer<typeof ApprovePlanInputSchema>;

export const FeaturePlanInputSchema = z
  .object({ featured: z.boolean() })
  .openapi("FeaturePlanInput");

// --- Rutas ----------------------------------------------------------------------------------------

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const forbidden = { content: errorContent, description: "Sin permiso" };
const notFound = { content: errorContent, description: "No existe o no puedes verlo" };
const rateLimited = { content: errorContent, description: "RATE_LIMITED" };
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });
const binary = z.string().openapi({ format: "binary" });
const PlanParamsSchema = z.object({ planId: z.uuid() });
const PlanStopParamsSchema = z.object({ planId: z.uuid(), stopId: z.uuid() });
const PlanMediaVariantParamsSchema = z.object({
  planId: z.uuid(),
  mediaId: z.uuid(),
  variant: z.enum(["imagen", "miniatura", "video", "portada"]),
});

// Públicas: sin `security`, el documento no exige sesión. Límite por IP (RATE_LIMIT_30).
export const listPlansRoute = createRoute({
  method: "get",
  path: "/v1/planes",
  request: { query: PlanListQuerySchema },
  responses: {
    200: { content: json(PlanListSchema), description: "Planes publicados, con cursor" },
    400: invalid,
    429: rateLimited,
  },
});

export const getPlanRoute = createRoute({
  method: "get",
  path: "/v1/planes/{planId}",
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(PlanSchema), description: "Ficha de la versión publicada" },
    400: invalid,
    404: notFound,
    429: rateLimited,
  },
});

export const getPlanMediaRoute = createRoute({
  method: "get",
  path: "/v1/planes/{planId}/medios/{mediaId}/{variant}",
  request: { params: PlanMediaVariantParamsSchema },
  responses: {
    200: {
      content: { "image/jpeg": { schema: binary }, "video/mp4": { schema: binary } },
      description:
        "Imagen, miniatura, vídeo (con Range) o portada. Cache-Control: public, max-age=31536000, immutable",
    },
    206: { content: { "video/mp4": { schema: binary } }, description: "Rango del vídeo" },
    400: invalid,
    404: notFound,
    416: { content: errorContent, description: "Rango no satisfacible" },
    429: rateLimited,
  },
});

export const usePlanRoute = createRoute({
  method: "post",
  path: "/v1/planes/{planId}/usar",
  security: bearer,
  request: {
    params: PlanParamsSchema,
    body: body(UsePlanInputSchema),
    // La misma clave en la misma cuenta, durante 24 h, devuelve la primera respuesta sin crear nada.
    headers: z.object({ "idempotency-key": z.uuid().optional() }),
  },
  responses: {
    201: { content: json(UsePlanResultSchema), description: "Plan usado en el viaje" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT: esa clave aún se está atendiendo" },
    422: { content: errorContent, description: "PLAN_DOES_NOT_FIT: no cabe desde ese día" },
  },
});

export const usePlanOptionsRoute = createRoute({
  method: "get",
  path: "/v1/planes/{planId}/usar/opciones",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(UsePlanOptionsSchema), description: "Viajes y días donde cabe" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const addStopToMyDayRoute = createRoute({
  method: "post",
  path: "/v1/planes/{planId}/paradas/{stopId}/a-mi-dia",
  security: bearer,
  request: { params: PlanStopParamsSchema, body: body(AddToMyDayInputSchema) },
  responses: {
    201: { description: "Parada añadida al día" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const listMyPlansRoute = createRoute({
  method: "get",
  path: "/v1/mis-planes",
  security: bearer,
  responses: {
    200: { content: json(MyPlanListSchema), description: "Planes de la persona" },
    401: unauthenticated,
  },
});

export const createPlanRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes",
  security: bearer,
  request: { body: body(CreatePlanInputSchema) },
  responses: {
    201: { content: json(DraftSchema), description: "Borrador creado desde el viaje" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: { content: errorContent, description: "PLAN_ALREADY_EXISTS (details.planId)" },
    422: { content: errorContent, description: "El viaje no tiene paradas" },
  },
});

export const getDraftRoute = createRoute({
  method: "get",
  path: "/v1/mis-planes/{planId}/borrador",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(DraftSchema), description: "Borrador en curso" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const putDraftRoute = createRoute({
  method: "put",
  path: "/v1/mis-planes/{planId}/borrador",
  security: bearer,
  request: {
    params: PlanParamsSchema,
    // El `updatedAt` del borrador que se editó: si ya no es el último, 412 y no se guarda.
    headers: z.object({ "if-match": z.iso.datetime().optional() }),
    body: body(DraftUpdateSchema),
  },
  responses: {
    200: { content: json(DraftSchema), description: "Borrador guardado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan está en revisión" },
    412: {
      content: errorContent,
      description: "PRECONDITION_FAILED: otro dispositivo lo guardó después",
    },
    422: { content: errorContent, description: "PLAN_ORIGINAL_BLURRED" },
  },
});

export const reloadDraftRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/borrador/recargar",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(DraftSchema), description: "Borrador recargado desde el viaje" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan está en revisión" },
  },
});

export const getDraftBudgetRoute = createRoute({
  method: "get",
  path: "/v1/mis-planes/{planId}/borrador/presupuesto",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: {
      content: json(DraftBudgetSchema),
      description: "Gasto real por persona y día del viaje, en euros (null si no se sabe)",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const uploadDraftPhotoRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/borrador/fotos",
  security: bearer,
  request: {
    params: PlanParamsSchema,
    body: {
      content: { "multipart/form-data": { schema: DraftPhotoUploadSchema } },
      required: true,
    },
  },
  responses: {
    201: { content: json(DraftPhotoResultSchema), description: "Foto difuminada subida" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "ID_CONFLICT" },
    413: { content: errorContent, description: "FILE_TOO_LARGE" },
    415: { content: errorContent, description: "UNSUPPORTED_FILE_TYPE" },
    422: { content: errorContent, description: "PHOTO_HAS_METADATA o demasiadas fotos" },
  },
});

export const submitPlanRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/enviar",
  security: bearer,
  request: { params: PlanParamsSchema, body: body(SubmitPlanInputSchema) },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan enviado a revisión" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: {
      content: errorContent,
      description: "PLAN_MEDIA_MISSING (details.mediaIds) o ya está en revisión",
    },
    422: {
      content: errorContent,
      description:
        "PLAN_NOT_SUBMITTABLE (details.missing) o PLAN_MEDIA_BLOCKED (details.mediaIds): foto quitada por moderación",
    },
  },
});

export const newPlanVersionRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/nueva-version",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    201: { content: json(DraftSchema), description: "Versión siguiente como borrador" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "Ya hay un borrador o una versión en revisión" },
  },
});

export const hidePlanRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/ocultar",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan oculto" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan no está publicado" },
  },
});

export const showPlanRoute = createRoute({
  method: "post",
  path: "/v1/mis-planes/{planId}/mostrar",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan visible otra vez" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan no está oculto (o está retirado)" },
  },
});

export const deletePlanRoute = createRoute({
  method: "delete",
  path: "/v1/mis-planes/{planId}",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    204: { description: "Plan eliminado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan ya se publicó alguna vez" },
  },
});

export const listReviewPlansRoute = createRoute({
  method: "get",
  path: "/v1/revision/planes",
  security: bearer,
  responses: {
    200: {
      content: json(ReviewQueueSchema),
      description: "Cola in_review, el más antiguo primero",
    },
    401: unauthenticated,
    404: notFound,
  },
});

export const getReviewPlanRoute = createRoute({
  method: "get",
  path: "/v1/revision/planes/{planId}",
  security: bearer,
  request: { params: PlanParamsSchema },
  responses: {
    200: { content: json(ReviewPlanSchema), description: "Versión enviada, con la selección" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const approvePlanRoute = createRoute({
  method: "post",
  path: "/v1/revision/planes/{planId}/aprobar",
  security: bearer,
  // El cuerpo es opcional: sin él (y sin insignia pedida) se aprueba como antes.
  request: {
    params: PlanParamsSchema,
    body: { content: json(ApprovePlanInputSchema), required: false },
  },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan publicado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan no está en revisión" },
  },
});

export const rejectPlanRoute = createRoute({
  method: "post",
  path: "/v1/revision/planes/{planId}/rechazar",
  security: bearer,
  request: { params: PlanParamsSchema, body: body(RejectInputSchema) },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan rechazado" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan no está en revisión" },
  },
});

export const featurePlanRoute = createRoute({
  method: "post",
  path: "/v1/revision/planes/{planId}/destacar",
  security: bearer,
  request: { params: PlanParamsSchema, body: body(FeaturePlanInputSchema) },
  responses: {
    200: { content: json(MyPlanSchema), description: "Plan destacado o no" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    409: { content: errorContent, description: "El plan no está publicado" },
  },
});

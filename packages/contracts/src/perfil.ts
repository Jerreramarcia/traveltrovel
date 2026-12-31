import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { PublicListSummarySchema } from "./guardados.js";
import { PlanRatingSchema, PlanSummarySchema } from "./planes.js";
import {
  CurrencySchema,
  EmailSchema,
  LanguageSchema,
  NameSchema,
  PreferencesPatchSchema,
  PreferencesSchema,
  UsernameSchema,
} from "./schemas.js";

// Quien escribe "Juanma" quiere el usuario "juanma": la API lo pasa a minúsculas antes de validarlo,
// para que el choque con un usuario existente dé 409 y no 400.
const UsernameInputSchema = z.string().trim().toLowerCase().pipe(UsernameSchema);

export const ProfileSchema = z
  .object({
    id: z.uuid(),
    username: UsernameSchema,
    name: NameSchema,
    email: EmailSchema,
    bio: z.string().max(280).nullable(),
    city: z.string().max(80).nullable(),
    language: LanguageSchema,
    currency: CurrencySchema,
    onboardingCompleted: z.boolean(),
    preferences: PreferencesSchema,
    createdAt: z.iso.datetime(),
  })
  .openapi("Profile");
export type Profile = z.infer<typeof ProfileSchema>;

export const ProfilePatchSchema = z
  .object({
    username: UsernameInputSchema,
    name: NameSchema,
    bio: z.string().max(280).nullable(),
    city: z.string().max(80).nullable(),
    language: LanguageSchema,
    currency: CurrencySchema,
    // Solo se puede marcar como completado: desmarcarlo no tiene sentido.
    onboardingCompleted: z.literal(true),
    preferences: PreferencesPatchSchema,
  })
  .partial()
  .openapi("ProfilePatch");
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

/**
 * La página de un creador (spec 6b §2.3). `username`, `city`, `bio` y `lists` solo salen con
 * «Perfil público» encendido; si no, `null` y `[]`. Los números y «Dónde ha estado» se cuentan con
 * sus planes publicados y visibles, nunca con sus viajes.
 */
export const CreatorPageSchema = z
  .object({
    profileId: z.uuid(),
    name: z.string(),
    /** La inicial del nombre, para el círculo (no hay avatares). */
    initial: z.string(),
    username: UsernameSchema.nullable(),
    city: z.string().max(80).nullable(),
    bio: z.string().max(280).nullable(),
    counters: z
      .object({
        /** Planes publicados y visibles. */
        plans: z.number().int().nonnegative(),
        /** La suma de los usos de esos planes. */
        travelers: z.number().int().nonnegative(),
      })
      .openapi("CreatorCounters"),
    /** Media de todas las reseñas visibles de sus planes; `null` sin reseñas. */
    rating: PlanRatingSchema,
    /** Planes con «Plan probado»; `null` si no tiene ninguno. */
    verifiedTrips: z.number().int().min(1).nullable(),
    /** «Dónde ha estado»: países y ciudades distintos de sus planes publicados. */
    places: z
      .object({ countries: z.number().int().nonnegative(), cities: z.number().int().nonnegative() })
      .openapi("CreatorPlaces"),
    plans: z.array(PlanSummarySchema),
    lists: z.array(PublicListSummarySchema),
    /** `true` si quien mira ha ocultado a este creador; sin sesión, `false`. */
    hiddenByMe: z.boolean(),
  })
  .openapi("CreatorPage");
export type CreatorPage = z.infer<typeof CreatorPageSchema>;

export const DataExportSchema = z
  .object({
    generatedAt: z.iso.datetime(),
    profile: ProfileSchema,
    preferences: PreferencesSchema,
    acceptances: z.array(
      z.object({ document: z.string(), version: z.string(), acceptedAt: z.iso.datetime() }),
    ),
    account: z.object({
      email: EmailSchema,
      loginMethods: z.array(z.enum(["password", "google"])),
    }),
    // Viajes con sus paradas, tal como los guarda la API (objetos abiertos: no es un contrato de lectura).
    viajes: z.object({ trips: z.array(z.record(z.string(), z.unknown())) }).optional(),
    // Participaciones en viajes e invitaciones creadas (sin token), también objetos abiertos.
    grupo: z
      .object({
        participations: z.array(z.record(z.string(), z.unknown())),
        invitations: z.array(z.record(z.string(), z.unknown())),
      })
      .optional(),
    // Avisos recibidos dentro de la app, objetos abiertos.
    notificaciones: z.array(z.record(z.string(), z.unknown())).optional(),
    // Gastos y pagos en que interviene la persona, objetos abiertos.
    gastos: z
      .object({
        expenses: z.array(z.record(z.string(), z.unknown())),
        settlements: z.array(z.record(z.string(), z.unknown())),
      })
      .optional(),
    // Reservas que creó la persona (sin ficheros), objetos abiertos.
    cartera: z.object({ bookings: z.array(z.record(z.string(), z.unknown())) }).optional(),
    // Fotos que subió la persona (sin imágenes), objetos abiertos.
    medios: z
      .object({
        photos: z.array(z.record(z.string(), z.unknown())),
        // Desde la fase 6a; una descarga anterior no lo lleva.
        videos: z.array(z.record(z.string(), z.unknown())).optional(),
        memories: z.array(z.record(z.string(), z.unknown())).optional(),
      })
      .optional(),
    // Planes que publicó la persona con su última versión (sin ficheros), objetos abiertos.
    planes: z.object({ plans: z.array(z.record(z.string(), z.unknown())) }).optional(),
    // Lo que guardó la persona: ids de planes, lugares con su copia y listas con sus elementos
    // (objetos abiertos). Desde la fase 6a; una descarga anterior no lo lleva.
    guardados: z
      .object({
        plans: z.array(z.string()),
        places: z.array(z.record(z.string(), z.unknown())),
        lists: z.array(z.record(z.string(), z.unknown())),
      })
      .optional(),
    // Mis reseñas, mis denuncias (motivo, cosa y fecha), los creadores que oculté y mis avisos de
    // cambio (objetos abiertos). Desde la fase 6b; una descarga anterior no lo lleva.
    comunidad: z
      .object({
        reviews: z.array(z.record(z.string(), z.unknown())),
        reports: z.array(z.record(z.string(), z.unknown())),
        hiddenCreators: z.array(z.record(z.string(), z.unknown())),
        stopNotices: z.array(z.record(z.string(), z.unknown())),
      })
      .optional(),
  })
  .openapi("DataExport");
export type DataExport = z.infer<typeof DataExportSchema>;

export const DeleteAccountRequestSchema = z
  .object({ confirmation: z.literal("ELIMINAR") })
  .openapi("DeleteAccountRequest");

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };

export const getMyProfileRoute = createRoute({
  method: "get",
  path: "/v1/perfil/yo",
  security: bearer,
  responses: {
    200: {
      content: { "application/json": { schema: ProfileSchema } },
      description: "Perfil de la persona autenticada",
    },
    401: unauthenticated,
  },
});

export const patchMyProfileRoute = createRoute({
  method: "patch",
  path: "/v1/perfil/yo",
  security: bearer,
  request: {
    body: { content: { "application/json": { schema: ProfilePatchSchema } }, required: true },
  },
  responses: {
    200: {
      content: { "application/json": { schema: ProfileSchema } },
      description: "Perfil actualizado",
    },
    400: { content: errorContent, description: "Petición inválida" },
    401: unauthenticated,
    409: { content: errorContent, description: "USERNAME_TAKEN" },
  },
});

export const getMyDataRoute = createRoute({
  method: "get",
  path: "/v1/perfil/yo/datos",
  security: bearer,
  responses: {
    200: {
      content: { "application/json": { schema: DataExportSchema } },
      description: "Descarga de los datos de la persona",
    },
    401: unauthenticated,
    503: { content: errorContent, description: "AUTH_PROVIDER_UNAVAILABLE" },
  },
});

export const deleteMyAccountRoute = createRoute({
  method: "delete",
  path: "/v1/perfil/yo",
  security: bearer,
  request: {
    body: {
      content: { "application/json": { schema: DeleteAccountRequestSchema } },
      required: true,
    },
  },
  responses: {
    204: { description: "Cuenta eliminada" },
    400: { content: errorContent, description: "Confirmación inválida" },
    401: unauthenticated,
    503: { content: errorContent, description: "AUTH_PROVIDER_UNAVAILABLE" },
  },
});

// Públicas: sin `security`, el documento no exige sesión; con una válida se sabe `hiddenByMe`.
export const getPublicProfileRoute = createRoute({
  method: "get",
  path: "/v1/perfil/{username}",
  request: { params: z.object({ username: UsernameInputSchema }) },
  responses: {
    200: {
      content: { "application/json": { schema: CreatorPageSchema } },
      description: "Página del creador con «Perfil público» encendido",
    },
    404: { content: errorContent, description: "No existe o no tiene «Perfil público»" },
    429: { content: errorContent, description: "RATE_LIMITED" },
  },
});

export const getCreatorRoute = createRoute({
  method: "get",
  path: "/v1/creadores/{profileId}",
  request: { params: z.object({ profileId: z.uuid() }) },
  responses: {
    200: {
      content: { "application/json": { schema: CreatorPageSchema } },
      description: "Página del creador: con planes publicados y visibles, o con «Perfil público»",
    },
    400: { content: errorContent, description: "Petición inválida" },
    404: { content: errorContent, description: "No existe o no tiene página" },
    429: { content: errorContent, description: "RATE_LIMITED" },
  },
});

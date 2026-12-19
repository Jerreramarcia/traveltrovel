import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import {
  CurrencySchema,
  EmailSchema,
  LanguageSchema,
  NameSchema,
  PreferencesSchema,
  UsernameSchema,
} from "./schemas.js";

export const ProfileSchema = z
  .object({
    id: z.uuid(),
    username: UsernameSchema,
    name: NameSchema,
    email: EmailSchema,
    avatarUrl: z.url().nullable(),
    bio: z.string().max(280).nullable(),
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
    username: UsernameSchema,
    name: NameSchema,
    bio: z.string().max(280).nullable(),
    avatarUrl: z.url().nullable(),
    language: LanguageSchema,
    currency: CurrencySchema,
    onboardingCompleted: z.boolean(),
    preferences: PreferencesSchema,
  })
  .partial()
  .openapi("ProfilePatch");
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

export const PublicProfileSchema = z
  .object({
    username: UsernameSchema,
    name: NameSchema,
    avatarUrl: z.url().nullable(),
    bio: z.string().max(280).nullable(),
  })
  .openapi("PublicProfile");
export type PublicProfile = z.infer<typeof PublicProfileSchema>;

export const DataExportSchema = z
  .object({
    exportedAt: z.iso.datetime(),
    profile: ProfileSchema,
    legalAcceptances: z.array(
      z.object({ id: z.string(), version: z.string(), acceptedAt: z.iso.datetime() }),
    ),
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
  },
});

export const getPublicProfileRoute = createRoute({
  method: "get",
  path: "/v1/perfil/{username}",
  request: { params: z.object({ username: UsernameSchema }) },
  responses: {
    200: {
      content: { "application/json": { schema: PublicProfileSchema } },
      description: "Perfil público",
    },
    404: { content: errorContent, description: "No existe o es privado" },
  },
});

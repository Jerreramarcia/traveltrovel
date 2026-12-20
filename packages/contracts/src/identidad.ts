import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import {
  EmailSchema,
  LEGAL_DOCUMENT_KEYS,
  NameSchema,
  OtpCodeSchema,
  PasswordSchema,
} from "./schemas.js";

export const SessionSchema = z
  .object({
    accessToken: z.string(),
    accessTokenExpiresAt: z.iso.datetime(),
    refreshToken: z.string(),
    user: z.object({ id: z.uuid(), emailVerified: z.boolean() }),
    // Verdadero solo cuando un acceso con Google ha creado la cuenta.
    isNewUser: z.boolean(),
  })
  .openapi("Session");
export type Session = z.infer<typeof SessionSchema>;

export const RegisterRequestSchema = z
  .object({
    name: NameSchema,
    email: EmailSchema,
    password: PasswordSchema,
    acceptedDocuments: z.array(z.string()).max(10),
  })
  .refine((v) => LEGAL_DOCUMENT_KEYS.every((key) => v.acceptedDocuments.includes(key)), {
    error: "Hay que aceptar todos los documentos legales",
    path: ["acceptedDocuments"],
  })
  .openapi("RegisterRequest");

export const VerifyRequestSchema = z
  .object({ email: EmailSchema, code: OtpCodeSchema })
  .openapi("VerifyRequest");
export const EmailRequestSchema = z.object({ email: EmailSchema }).openapi("EmailRequest");
export const LoginRequestSchema = z
  .object({ email: EmailSchema, password: z.string().min(1).max(128) })
  .openapi("LoginRequest");
export const RefreshRequestSchema = z
  .object({ refreshToken: z.string().min(1) })
  .openapi("RefreshRequest");
export const NewPasswordRequestSchema = z
  .object({ email: EmailSchema, code: OtpCodeSchema, password: PasswordSchema })
  .openapi("NewPasswordRequest");
export const ChangePasswordRequestSchema = z
  .object({ currentPassword: z.string().min(1).max(128), newPassword: PasswordSchema })
  .openapi("ChangePasswordRequest");
export const AccountsResponseSchema = z
  .object({ methods: z.array(z.enum(["password", "google"])) })
  .openapi("AccountsResponse");
export const GoogleStartResponseSchema = z
  .object({ url: z.url(), challenge: z.string() })
  .openapi("GoogleStartResponse");
export const GoogleRedeemRequestSchema = z
  .object({ verifier: z.string().min(1), challenge: z.string().min(1) })
  .openapi("GoogleRedeemRequest");

const bearer = [{ bearerAuth: [] }];
// El token de renovación (la sesión del proveedor) solo viaja aquí: el de acceso no lo identifica.
const requiredRefreshHeader = z.object({ "x-refresh-token": z.string().min(1) });
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const json = <T extends z.ZodType>(schema: T) => ({
  content: { "application/json": { schema } },
  required: true as const,
});
const sessionOk = {
  content: { "application/json": { schema: SessionSchema } },
  description: "Sesión iniciada",
};
const errors = {
  400: { content: errorContent, description: "Petición o código inválido" },
  429: { content: errorContent, description: "RATE_LIMITED" },
  503: { content: errorContent, description: "AUTH_PROVIDER_UNAVAILABLE" },
};
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };

export const registerRoute = createRoute({
  method: "post",
  path: "/v1/identidad/registro",
  request: { body: json(RegisterRequestSchema) },
  responses: {
    202: { description: "Código enviado; la respuesta no revela si el correo ya existía" },
    ...errors,
  },
});

export const verifyRoute = createRoute({
  method: "post",
  path: "/v1/identidad/verificar",
  request: { body: json(VerifyRequestSchema) },
  responses: { 200: sessionOk, ...errors },
});

export const resendCodeRoute = createRoute({
  method: "post",
  path: "/v1/identidad/reenviar-codigo",
  request: { body: json(EmailRequestSchema) },
  responses: { 202: { description: "Código reenviado si procede" }, ...errors },
});

export const loginRoute = createRoute({
  method: "post",
  path: "/v1/identidad/entrar",
  request: { body: json(LoginRequestSchema) },
  responses: {
    200: sessionOk,
    401: { content: errorContent, description: "INVALID_CREDENTIALS" },
    ...errors,
  },
});

export const refreshRoute = createRoute({
  method: "post",
  path: "/v1/identidad/renovar",
  request: { body: json(RefreshRequestSchema) },
  responses: { 200: sessionOk, 401: unauthenticated, ...errors },
});

export const logoutRoute = createRoute({
  method: "post",
  path: "/v1/identidad/salir",
  // Sin Bearer: el token de renovación identifica la sesión, así que también se puede cerrar con el
  // token de acceso caducado. Con un token inválido responde igual 204, sin filtrar nada.
  request: { headers: requiredRefreshHeader },
  responses: {
    204: { description: "Sesión cerrada (o ya no existía)" },
    ...errors,
  },
});

export const recoverRoute = createRoute({
  method: "post",
  path: "/v1/identidad/recuperar",
  request: { body: json(EmailRequestSchema) },
  responses: { 202: { description: "Código enviado si la cuenta existe" }, ...errors },
});

export const newPasswordRoute = createRoute({
  method: "post",
  path: "/v1/identidad/nueva-clave",
  request: { body: json(NewPasswordRequestSchema) },
  responses: { 204: { description: "Contraseña cambiada" }, ...errors },
});

export const changePasswordRoute = createRoute({
  method: "post",
  path: "/v1/identidad/cambiar-clave",
  security: bearer,
  request: { headers: requiredRefreshHeader, body: json(ChangePasswordRequestSchema) },
  responses: {
    200: {
      content: { "application/json": { schema: SessionSchema } },
      description: "Sesión nueva: la anterior queda invalidada (ADR 0003)",
    },
    401: unauthenticated,
    ...errors,
  },
});

export const accountsRoute = createRoute({
  method: "get",
  path: "/v1/identidad/cuentas",
  security: bearer,
  responses: {
    200: {
      content: { "application/json": { schema: AccountsResponseSchema } },
      description: "Métodos de acceso conectados",
    },
    401: unauthenticated,
  },
});

export const unlinkGoogleRoute = createRoute({
  method: "delete",
  path: "/v1/identidad/cuentas/google",
  security: bearer,
  responses: {
    204: { description: "Google desconectado" },
    401: unauthenticated,
    409: { content: errorContent, description: "LAST_LOGIN_METHOD" },
  },
});

export const googleStartRoute = createRoute({
  method: "get",
  path: "/v1/identidad/google/iniciar",
  request: { query: z.object({ returnTo: z.string().min(1) }) },
  responses: {
    200: {
      content: { "application/json": { schema: GoogleStartResponseSchema } },
      description: "URL de Google y desafío (JSON, no 302; ADR 0003)",
    },
    ...errors,
  },
});

export const googleReturnRoute = createRoute({
  method: "get",
  path: "/v1/identidad/google/vuelta",
  responses: {
    200: {
      content: { "text/html": { schema: z.string() } },
      description: "HTML de rebote hacia la app",
    },
  },
});

export const googleRedeemRoute = createRoute({
  method: "post",
  path: "/v1/identidad/google/canjear",
  request: { body: json(GoogleRedeemRequestSchema) },
  responses: {
    200: sessionOk,
    409: { content: errorContent, description: "GOOGLE_EMAIL_CONFLICT" },
    ...errors,
  },
});

import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

export const LegalDocumentsResponseSchema = z
  .object({
    documents: z.array(z.object({ id: z.string(), version: z.string(), title: z.string() })),
  })
  .openapi("LegalDocumentsResponse");

export const legalDocumentsRoute = createRoute({
  method: "get",
  path: "/v1/legal/documentos",
  responses: {
    200: {
      content: { "application/json": { schema: LegalDocumentsResponseSchema } },
      description: "Documentos legales vigentes",
    },
    500: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Error interno inesperado",
    },
  },
});

export const AcceptLegalRequestSchema = z
  .object({
    // `<id>@<versión>`, como en el registro. Que sean vigentes lo comprueba la API: lo
    // desconocido o desfasado responde 400 `INVALID_REQUEST`.
    documents: z.array(z.string().min(1).max(100)).min(1).max(10),
  })
  .openapi("AcceptLegalRequest");

export const acceptLegalRoute = createRoute({
  method: "post",
  path: "/v1/legal/aceptar",
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: AcceptLegalRequestSchema } }, required: true },
  },
  responses: {
    204: {
      description: "Aceptación registrada (idempotente: repetirla no duplica ni cambia la fecha)",
    },
    400: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "INVALID_REQUEST: documento desconocido o que no es la versión vigente",
    },
    401: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Sin sesión válida",
    },
  },
});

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

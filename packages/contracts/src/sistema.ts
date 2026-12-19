import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

export const SystemStatusSchema = z
  .object({
    status: z.enum(["ok", "degraded"]),
    minAppVersion: z.string().nullable(),
    environment: z.enum(["local", "staging", "production"]),
  })
  .openapi("SystemStatus");

export type SystemStatus = z.infer<typeof SystemStatusSchema>;

export const systemStatusRoute = createRoute({
  method: "get",
  path: "/v1/sistema/estado",
  responses: {
    200: {
      content: { "application/json": { schema: SystemStatusSchema } },
      description: "Sistema operativo",
    },
    503: {
      content: { "application/json": { schema: SystemStatusSchema } },
      description: "Sistema degradado (por ejemplo, base de datos sin respuesta)",
    },
    500: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Error interno inesperado",
    },
  },
});

import { z } from "@hono/zod-openapi";

export const ERROR_CODES = ["NOT_FOUND", "INTERNAL_ERROR", "INVALID_REQUEST"] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
    }),
  })
  .openapi("ErrorResponse");

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

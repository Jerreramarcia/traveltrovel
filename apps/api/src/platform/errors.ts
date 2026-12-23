import type { ErrorCode, ErrorResponse } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ErrorReporter, Logger } from "./observability.js";
import { RATE_LIMIT_RETRY_AFTER_SECONDS } from "./rate-limit.js";
import { redact } from "./redact.js";

export const notFound: NotFoundHandler = (c: Context) =>
  c.json<ErrorResponse>({ error: { code: "NOT_FOUND", message: "Ruta no encontrada" } }, 404);

const HTTP_ERRORS: Record<number, { code: ErrorCode; message: string }> = {
  400: { code: "INVALID_REQUEST", message: "Petición no válida" },
  401: { code: "UNAUTHENTICATED", message: "No autenticado" },
  403: { code: "FORBIDDEN", message: "Sin permiso" },
  404: { code: "NOT_FOUND", message: "No encontrado" },
  429: { code: "RATE_LIMITED", message: "Demasiadas peticiones" },
};

/** Todo `RATE_LIMITED`, venga de donde venga, dice cuándo reintentar. */
function retryAfterFor(c: Context, code: string): void {
  if (code === "RATE_LIMITED") c.header("Retry-After", String(RATE_LIMIT_RETRY_AFTER_SECONDS));
}

export function onError(deps: { errorReporter: ErrorReporter; logger: Logger }): ErrorHandler {
  return (err, c) => {
    if (err instanceof DomainError) {
      retryAfterFor(c, err.code);
      return c.json<ErrorResponse>(
        {
          error: {
            code: err.code,
            message: err.message,
            ...(err.details && { details: err.details }),
          },
        },
        err.status,
      );
    }
    // El motivo original de una HTTPException no se filtra: solo el código genérico.
    const mapped = err instanceof HTTPException ? HTTP_ERRORS[err.status] : undefined;
    if (err instanceof HTTPException && mapped) {
      retryAfterFor(c, mapped.code);
      return c.json<ErrorResponse>({ error: mapped }, err.status as 400 | 401 | 403 | 404 | 429);
    }
    try {
      deps.errorReporter.capture(err);
    } catch (reportError) {
      // Un reporter roto nunca debe romper la respuesta JSON 500.
      deps.logger.error("error reporter failed", {
        name: reportError instanceof Error ? reportError.name : typeof reportError,
      });
    }
    // El mensaje va al log (privado) y redactado, nunca a la respuesta.
    deps.logger.error("unhandled error", redact(err) as Record<string, unknown>);
    return c.json<ErrorResponse>(
      { error: { code: "INTERNAL_ERROR", message: "Error interno" } },
      500,
    );
  };
}

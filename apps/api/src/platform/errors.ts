import type { ErrorResponse } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import type { ErrorReporter, Logger } from "./observability.js";

export const notFound: NotFoundHandler = (c: Context) =>
  c.json<ErrorResponse>({ error: { code: "NOT_FOUND", message: "Ruta no encontrada" } }, 404);

export function onError(deps: { errorReporter: ErrorReporter; logger: Logger }): ErrorHandler {
  return (err, c) => {
    if (err instanceof DomainError) {
      return c.json<ErrorResponse>({ error: { code: err.code, message: err.message } }, 400);
    }
    try {
      deps.errorReporter.capture(err);
    } catch (reportError) {
      // Un reporter roto nunca debe romper la respuesta JSON 500.
      deps.logger.error("error reporter failed", {
        name: reportError instanceof Error ? reportError.name : typeof reportError,
      });
    }
    // El mensaje va al log (privado), nunca a la respuesta.
    deps.logger.error("unhandled error", { name: err.name, message: err.message });
    return c.json<ErrorResponse>(
      { error: { code: "INTERNAL_ERROR", message: "Error interno" } },
      500,
    );
  };
}

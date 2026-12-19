import { DomainError } from "@app/shared";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import type { ErrorReporter, Logger } from "./observability.js";

type ErrorBody = { error: { code: string; message: string } };

export const notFound: NotFoundHandler = (c: Context) =>
  c.json<ErrorBody>({ error: { code: "NOT_FOUND", message: "Ruta no encontrada" } }, 404);

export function onError(deps: { errorReporter: ErrorReporter; logger: Logger }): ErrorHandler {
  return (err, c) => {
    if (err instanceof DomainError) {
      return c.json<ErrorBody>({ error: { code: err.code, message: err.message } }, 400);
    }
    deps.errorReporter.capture(err);
    deps.logger.error("unhandled error", { name: err.name });
    return c.json<ErrorBody>({ error: { code: "INTERNAL_ERROR", message: "Error interno" } }, 500);
  };
}

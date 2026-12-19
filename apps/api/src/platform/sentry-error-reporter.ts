import * as Sentry from "@sentry/cloudflare";
import { wrapRequestHandler } from "@sentry/cloudflare/request";
import type { Environment } from "./config.js";
import type { ErrorReporter } from "./observability.js";

/**
 * Reporter sobre Sentry. El SDK lo inicializa `withSentryRequest` (en `main.ts`) con el DSN,
 * así que aquí solo se envía la excepción, etiquetada con el entorno.
 */
export function createSentryErrorReporter(environment: Environment): ErrorReporter {
  return {
    capture(error, context) {
      Sentry.withScope((scope) => {
        scope.setTag("environment", environment);
        if (context) scope.setExtras(context);
        Sentry.captureException(error);
      });
    },
  };
}

/** Envuelve el atendimiento de una petición con Sentry; inicializa el SDK con el DSN. */
export function withSentryRequest(
  options: { dsn: string; environment: Environment },
  request: Request,
  context: ExecutionContext,
  serve: () => Response | Promise<Response>,
): Promise<Response> {
  return wrapRequestHandler({ options, request, context }, serve);
}

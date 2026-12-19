import * as Sentry from "@sentry/cloudflare";
import type { Environment } from "./config.js";
import type { ErrorReporter } from "./observability.js";

/**
 * Reporter sobre Sentry. El SDK lo inicializa `wrapRequestHandler` (en `main.ts`) con el DSN,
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

import * as Sentry from "@sentry/cloudflare";
import { wrapRequestHandler } from "@sentry/cloudflare/request";
import type { Environment } from "./config.js";
import type { ErrorReporter } from "./observability.js";
import { redact } from "./redact.js";

type Scrubbable = Record<string, unknown> & {
  exception?: { values?: Array<Record<string, unknown>> };
  request?: Record<string, unknown>;
  user?: Record<string, unknown>;
};

/**
 * Red de seguridad antes de enviar: aunque se desactive la recogida de datos, ningún evento sale con
 * cuerpos de petición, correos, `params: …` de consultas ni claves sensibles (spec §4). Aplica
 * `redact` a mensajes de excepción, `extra`, `request`, `breadcrumbs`, `contexts`, `tags` y `message`.
 */
export function scrubSentryEvent<T extends object>(event: T): T {
  const e = event as unknown as Scrubbable;
  for (const value of e.exception?.values ?? []) {
    if (typeof value["value"] === "string") value["value"] = redact(value["value"]);
  }
  if (e.request) {
    delete e.request["data"];
    delete e.request["cookies"];
    delete e.request["query_string"];
    e.request = redact(e.request) as Record<string, unknown>;
  }
  if (e.user) delete e.user["ip_address"];
  for (const key of ["extra", "breadcrumbs", "contexts", "message", "tags"]) {
    if (e[key] !== undefined) e[key] = redact(e[key]);
  }
  return event;
}

/** Opciones del SDK: sin cuerpos, cabeceras, cookies, IP ni parámetros de consulta, y con depurado final en `beforeSend`. */
export function sentryOptions(dsn: string, environment: Environment) {
  return {
    dsn,
    environment,
    dataCollection: {
      httpBodies: [],
      httpHeaders: false,
      userInfo: false,
      cookies: false,
      urlQueryParams: false,
      databaseQueryData: false,
    },
    beforeSend: <T extends object>(event: T): T => scrubSentryEvent(event),
  };
}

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
  return wrapRequestHandler(
    { options: sentryOptions(options.dsn, options.environment), request, context },
    serve,
  );
}

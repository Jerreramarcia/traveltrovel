import { wrapRequestHandler } from "@sentry/cloudflare/request";
import { createApp } from "./app.js";
import { DrizzleSettingsRepository } from "./modules/sistema/index.js";
import { loadConfig } from "./platform/config.js";
import { createDb } from "./platform/db.js";
import {
  createConsoleLogger,
  noopErrorReporter,
  type ErrorReporter,
  type Logger,
} from "./platform/observability.js";
import { createSentryErrorReporter } from "./platform/sentry-error-reporter.js";

type Handler = {
  fetch(request: Request, env: Record<string, unknown>, ctx: ExecutionContext): Promise<Response>;
};

const internalError = () =>
  Response.json({ error: { code: "INTERNAL_ERROR", message: "Error interno" } }, { status: 500 });

/** Las sustituciones existen solo para las pruebas; en producción valen los valores por defecto. */
export type HandlerOverrides = {
  logger?: Logger;
  createDb?: typeof createDb;
  createApp?: typeof createApp;
};

/** Raíz de composición: en cada petición carga la config y arma las dependencias. */
export function createHandler(overrides: HandlerOverrides = {}): Handler {
  const logger = overrides.logger ?? createConsoleLogger();
  const openDb = overrides.createDb ?? createDb;
  const buildApp = overrides.createApp ?? createApp;

  return {
    async fetch(request, env, ctx) {
      let config;
      try {
        config = loadConfig(env);
      } catch (error) {
        // Nunca se sirve con una configuración a medias, y el cliente no ve el detalle.
        logger.error("invalid config", {
          message: error instanceof Error ? error.message : String(error),
        });
        return internalError();
      }

      const database = openDb(config.databaseUrl);
      try {
        const errorReporter: ErrorReporter = config.sentryDsn
          ? createSentryErrorReporter(config.environment)
          : noopErrorReporter;
        const app = buildApp({
          config,
          settings: new DrizzleSettingsRepository(database.db),
          errorReporter,
          logger,
        });
        const serve = () => app.fetch(request, env, ctx);

        return config.sentryDsn
          ? await wrapRequestHandler(
              {
                options: { dsn: config.sentryDsn, environment: config.environment },
                request,
                context: ctx,
              },
              serve,
            )
          : await serve();
      } catch (error) {
        logger.error("request setup failed", {
          name: error instanceof Error ? error.name : typeof error,
        });
        return internalError();
      } finally {
        ctx.waitUntil(database.close());
      }
    },
  };
}

export default createHandler();

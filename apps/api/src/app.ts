import { OpenAPIHono } from "@hono/zod-openapi";
import { registerSistemaRoutes, type SettingsRepository } from "./modules/sistema/index.js";
import type { Config } from "./platform/config.js";
import { notFound, onError } from "./platform/errors.js";
import { defaultHook } from "./platform/validation.js";
import type { ErrorReporter, Logger } from "./platform/observability.js";

export type AppDeps = {
  config: Config;
  settings: SettingsRepository;
  errorReporter: ErrorReporter;
  logger: Logger;
};

export function createApp(deps: AppDeps): OpenAPIHono {
  const app = new OpenAPIHono({ defaultHook });
  app.notFound(notFound);
  app.onError(onError(deps));
  registerSistemaRoutes(app, {
    settings: deps.settings,
    environment: deps.config.environment,
    errorReporter: deps.errorReporter,
  });
  return app;
}

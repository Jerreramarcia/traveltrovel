import { systemStatusRoute } from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Environment } from "../../../platform/config.js";
import type { ErrorReporter } from "../../../platform/observability.js";
import { getSystemStatus } from "../application/get-system-status.js";
import type { SettingsRepository } from "../application/settings-repository.js";

export type SistemaDeps = {
  settings: SettingsRepository;
  environment: Environment;
  errorReporter: ErrorReporter;
};

export function registerSistemaRoutes(app: OpenAPIHono, deps: SistemaDeps): void {
  app.openapi(systemStatusRoute, async (c) => {
    const status = await getSystemStatus(deps);
    return status.status === "ok" ? c.json(status, 200) : c.json(status, 503);
  });
}

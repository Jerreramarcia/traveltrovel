import type { SystemStatus } from "@app/contracts";
import type { Environment } from "../../../platform/config.js";
import type { ErrorReporter } from "../../../platform/observability.js";
import { deriveHealth } from "../domain/system-status.js";
import type { SettingsRepository } from "./settings-repository.js";

export async function getSystemStatus(deps: {
  settings: SettingsRepository;
  environment: Environment;
  errorReporter: ErrorReporter;
}): Promise<SystemStatus> {
  try {
    const minAppVersion = await deps.settings.getMinAppVersion();
    return { status: deriveHealth(true), minAppVersion, environment: deps.environment };
  } catch (error) {
    deps.errorReporter.capture(error);
    return { status: deriveHealth(false), minAppVersion: null, environment: deps.environment };
  }
}

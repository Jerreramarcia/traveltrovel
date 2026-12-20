import * as Sentry from "@sentry/react-native";
import { scrubBreadcrumb, scrubEvent } from "./sentry-scrub";
import type { AppConfig } from "../config";

/**
 * Inicia Sentry solo si hay DSN. En Expo Go no existe el módulo nativo de
 * Sentry: el SDK sigue capturando errores de JavaScript, sin los nativos.
 */
export function initSentry(config: AppConfig): void {
  if (config.sentryDsn === undefined) return;
  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.environment,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
}

import { createApiClient, type ApiClient } from "@app/contracts/client";
import { appConfig } from "../config";

// Único punto de la app que habla con la red (regla de ESLint `no-restricted-globals`).
let client: ApiClient | undefined;

export function getApiClient(): ApiClient {
  if (!appConfig.ok) {
    throw new Error(`Configuración inválida: ${appConfig.error.join(", ")}`);
  }
  client ??= createApiClient(appConfig.value.apiUrl);
  return client;
}

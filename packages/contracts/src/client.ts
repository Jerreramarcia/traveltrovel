import createClient from "openapi-fetch";
import type { paths } from "./generated/openapi.js";

// Tipos de las rutas para quien consume el cliente sin importar @app/contracts (zod, hono).
export type { paths };

export type ApiClient = ReturnType<typeof createClient<paths>>;

export type ApiClientOptions = {
  /** Compatible con `fetch` global; también acepta `(req) => app.fetch(req)` en tests. */
  fetch?: (request: Request) => Response | Promise<Response>;
  /** Corta la petición pasado este tiempo. Por defecto, 10 s. */
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;

export function createApiClient(baseUrl: string, options: ApiClientOptions = {}): ApiClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // `fetch` global resuelto en cada llamada, no al crear el cliente.
  const baseFetch = options.fetch ?? ((request: Request) => fetch(request));
  return createClient<paths>({
    baseUrl,
    fetch: async (request: Request) =>
      // `request.signal` es la del llamante (si la hay); la combinamos con el plazo.
      await baseFetch(
        new Request(request, {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
        }),
      ),
  });
}

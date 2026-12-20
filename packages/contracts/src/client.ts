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
    fetch: (request: Request) => fetchWithTimeout(baseFetch, request, timeoutMs),
  });
}

/**
 * Llama a `baseFetch` y rechaza con un `TimeoutError` pasado `timeoutMs`, o con el motivo del
 * llamante si `request.signal` se aborta antes.
 *
 * El plazo es un temporizador propio y el rechazo sale de nuestra propia señal, no de la que ve
 * `baseFetch`: en Node, `AbortSignal.any`, `AbortSignal.timeout` y la señal que `new Request`
 * copia se enlazan con referencias débiles, y un GC a mitad de petición podía dejar el plazo sin
 * disparar (el test del plazo se colgaba en CI). La señal se pasa igualmente a `baseFetch` para
 * que cancele la petición de red.
 */
async function fetchWithTimeout(
  baseFetch: (request: Request) => Response | Promise<Response>,
  request: Request,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    // `Error` con nombre, no `DOMException`: React Native no la tiene.
    const timeout = new Error("La petición superó el plazo");
    timeout.name = "TimeoutError";
    controller.abort(timeout);
  }, timeoutMs);
  // Como `AbortSignal.timeout`: el plazo no mantiene vivo el proceso de Node por sí solo.
  (timer as { unref?: () => void }).unref?.();
  const forwardCallerAbort = () => {
    controller.abort(request.signal.reason);
  };
  if (request.signal.aborted) forwardCallerAbort();
  else request.signal.addEventListener("abort", forwardCallerAbort, { once: true });

  const aborted = new Promise<never>((_resolve, reject) => {
    const rejectWithReason = () => {
      reject(controller.signal.reason as Error);
    };
    if (controller.signal.aborted) rejectWithReason();
    else controller.signal.addEventListener("abort", rejectWithReason, { once: true });
  });
  // Sin esto, el rechazo de `aborted` tras ganar `baseFetch` sería un rechazo no gestionado.
  aborted.catch(() => {});

  try {
    return await Promise.race([
      baseFetch(new Request(request, { signal: controller.signal })),
      aborted,
    ]);
  } finally {
    request.signal.removeEventListener("abort", forwardCallerAbort);
  }
}

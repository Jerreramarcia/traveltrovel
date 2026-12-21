import type { RateLimitBinding } from "../../../../platform/rate-limit.js";
import type { GeocodingCache, RequestGate } from "./nominatim-geocoding.js";

/** Clave fija: el límite es global a todo el servicio, no por persona. */
const GLOBAL_KEY = "geocoder";
/** Host sintético: la clave de la caché es una URL, pero nunca se pide. */
const CACHE_ORIGIN = "https://geocoder-cache.internal/";

/** Puerta sobre el binding `RATE_LIMIT_GEOCODER` de Workers (10 por 10 s, global). */
export function createWorkersRequestGate(binding: RateLimitBinding): RequestGate {
  return {
    async tryAcquire() {
      const { success } = await binding.limit({ key: GLOBAL_KEY });
      return success;
    },
  };
}

type CacheLike = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

/** Caché sobre la Cache API de Workers (`caches.default`); sin ella (Node), `undefined`. */
export function createWorkersGeocodingCache(
  store: CacheLike | undefined = (globalThis as { caches?: { default?: CacheLike } }).caches
    ?.default,
): GeocodingCache | undefined {
  if (!store) return undefined;
  const requestFor = (key: string) => new Request(`${CACHE_ORIGIN}${key}`);
  return {
    async get(key) {
      const hit = await store.match(requestFor(key));
      return hit ? await hit.text() : undefined;
    },
    async put(key, value, ttlSeconds) {
      await store.put(
        requestFor(key),
        new Response(value, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": `public, max-age=${String(ttlSeconds)}`,
          },
        }),
      );
    },
  };
}

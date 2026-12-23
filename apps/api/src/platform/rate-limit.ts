/**
 * `Retry-After` de toda respuesta `RATE_LIMITED`: el periodo de los bindings de Workers, al que se
 * escalan todas las políticas (ver `createWorkersRateLimiter`).
 */
export const RATE_LIMIT_RETRY_AFTER_SECONDS = 60;

/** Límite de peticiones por clave: `allowed` es falso cuando la clave ya agotó su cupo. */
export interface RateLimiter {
  hit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean }>;
}

/**
 * Adaptador para tests: ventanas fijas exactas. La primera petición de una clave abre una
 * ventana de `windowSeconds`; pasada, la siguiente abre otra.
 */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  hit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean }> {
    const now = this.now();
    let window = this.windows.get(key);
    if (!window || now - window.start >= windowSeconds * 1000) {
      window = { start: now, count: 0 };
      this.windows.set(key, window);
    }
    window.count += 1;
    return Promise.resolve({ allowed: window.count <= limit });
  }
}

/** Forma del binding `ratelimits` de Workers (`RateLimit` de worker-configuration.d.ts). */
export type RateLimitBinding = { limit(options: { key: string }): Promise<{ success: boolean }> };

/**
 * Límite equivalente en periodos de 60 s: `max(1, ceil(limit * 60 / windowSeconds))`. Con las
 * políticas de identidad (5 por 10 min, 3 por 10 min, 20 por hora, 10 por 10 min) sale 1 por
 * 60 s; `entrar` por IP (5 por 60 s) sale 5.
 */
export function scaledLimit(limit: number, windowSeconds: number): number {
  return Math.max(1, Math.ceil((limit * 60) / windowSeconds));
}

/**
 * Adaptador de producción sobre los bindings `ratelimits` de Workers.
 *
 * El binding es aproximado (cada ubicación cuenta por su lado) y solo admite periodos de 10 o
 * 60 s (ADR 0003), así que cada política («por 10 minutos», «por hora») se escala a su
 * equivalente en 60 s con `scaledLimit` y usa el binding de ese límite (`bindings`: uno por
 * límite escalado, todos con periodo de 60 s). Las políticas se distinguen por la clave, que
 * lleva el nombre de la ruta. La resolución es de 1 por 60 s: el límite efectivo es más laxo que
 * el de la política, y un reintento legítimo antes de 60 s puede recibir 429 (ADR 0003).
 *
 * Si el binding falla, deja pasar: un fallo del límite no debe tumbar el acceso de nadie.
 */
export function createWorkersRateLimiter(
  bindings: readonly { limit: number; binding: RateLimitBinding }[],
): RateLimiter {
  return {
    async hit(key, limit, windowSeconds) {
      const scaled = scaledLimit(limit, windowSeconds);
      const entry = bindings.find((b) => b.limit === scaled);
      // Error de configuración, no de ejecución: no se silencia.
      if (!entry) {
        throw new Error(`No hay binding de Rate Limiting de ${String(scaled)} por 60 s`);
      }
      try {
        const outcome = await entry.binding.limit({ key });
        return { allowed: outcome.success };
      } catch {
        return { allowed: true };
      }
    },
  };
}

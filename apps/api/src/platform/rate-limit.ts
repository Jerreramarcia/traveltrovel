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
 * Adaptador de producción sobre los bindings `ratelimits` de Workers.
 *
 * El binding es aproximado (cada ubicación cuenta por su lado) y solo admite periodos de 10 o
 * 60 s (ADR 0003), así que los límites del plan («por 10 minutos», «por hora») se aproximan con
 * un binding por límite y periodo de 60 s: se elige por `limit`, y `windowSeconds` solo lo
 * respeta el adaptador en memoria. Es una defensa contra abusos gruesos; los intentos de un
 * código los limita además Neon.
 *
 * Si el binding falla, deja pasar: un fallo del límite no debe tumbar el acceso de nadie.
 */
export function createWorkersRateLimiter(
  bindings: readonly { limit: number; binding: RateLimitBinding }[],
): RateLimiter {
  return {
    async hit(key, limit) {
      const entry = bindings.find((b) => b.limit === limit);
      // Error de configuración, no de ejecución: no se silencia.
      if (!entry)
        throw new Error(`No hay binding de Rate Limiting para el límite ${String(limit)}`);
      try {
        const outcome = await entry.binding.limit({ key });
        return { allowed: outcome.success };
      } catch {
        return { allowed: true };
      }
    },
  };
}

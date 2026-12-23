// Resultado uniforme de las llamadas a la API: ninguna lanza (ni sin red ni por el plazo).
// No se registra nada de lo que viaja (correos, códigos, tokens, datos personales).

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code?: string;
      details?: Record<string, unknown>;
      /** Segundos de `Retry-After`, si la respuesta lo trae. */
      retryAfter?: number;
    };

type Raw<T> = {
  data?: T;
  error?: unknown;
  response: { ok: boolean; status: number; headers?: { get(name: string): string | null } };
};

function retryAfterOf(raw: Raw<unknown>): number | undefined {
  const value = Number(raw.response.headers?.get("Retry-After"));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function toResult<T>(raw: Raw<T>): ApiResult<T> {
  if (raw.response.ok) return { ok: true, data: raw.data as T };
  const body = raw.error as { error?: { code?: unknown; details?: unknown } } | undefined;
  const code = body?.error?.code;
  const details = body?.error?.details;
  const retryAfter = retryAfterOf(raw);
  return {
    ok: false,
    status: raw.response.status,
    ...(typeof code === "string" ? { code } : {}),
    ...(retryAfter === undefined ? {} : { retryAfter }),
    ...(typeof details === "object" && details !== null && !Array.isArray(details)
      ? { details: details as Record<string, unknown> }
      : {}),
  };
}

export async function guarded<T>(run: () => Promise<Raw<T>>): Promise<ApiResult<T>> {
  try {
    return toResult(await run());
  } catch {
    // Sin red o petición cortada por el plazo.
    return { ok: false, status: 0 };
  }
}

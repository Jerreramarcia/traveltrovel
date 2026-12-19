import { getApiClient } from "../../lib/api";
import type { StoredSession } from "../../lib/session";

// Llamadas de las pantallas de acceso. Ninguna lanza: devuelven `ApiResult`.
// No se registra nada de lo que viaja (correos, códigos, tokens, verificador ni desafío).

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; code?: string };

type Raw<T> = { data?: T; error?: unknown; response: { ok: boolean; status: number } };

function toResult<T>(raw: Raw<T>): ApiResult<T> {
  if (raw.response.ok) return { ok: true, data: raw.data as T };
  const body = raw.error as { error?: { code?: unknown } } | undefined;
  const code = body?.error?.code;
  return typeof code === "string"
    ? { ok: false, status: raw.response.status, code }
    : { ok: false, status: raw.response.status };
}

async function guarded<T>(run: () => Promise<Raw<T>>): Promise<ApiResult<T>> {
  try {
    return toResult(await run());
  } catch {
    // Sin red o petición cortada por el plazo.
    return { ok: false, status: 0 };
  }
}

export const register = async (body: {
  name: string;
  email: string;
  password: string;
  acceptedDocuments: string[];
}) =>
  await guarded<undefined>(
    async () => await getApiClient().POST("/v1/identidad/registro", { body }),
  );

export const verifyEmail = async (body: { email: string; code: string }) =>
  await guarded<StoredSession>(
    async () => await getApiClient().POST("/v1/identidad/verificar", { body }),
  );

export const resendCode = async (email: string) =>
  await guarded<undefined>(
    async () => await getApiClient().POST("/v1/identidad/reenviar-codigo", { body: { email } }),
  );

export const login = async (body: { email: string; password: string }) =>
  await guarded<StoredSession>(
    async () => await getApiClient().POST("/v1/identidad/entrar", { body }),
  );

export const recoverPassword = async (email: string) =>
  await guarded<undefined>(
    async () => await getApiClient().POST("/v1/identidad/recuperar", { body: { email } }),
  );

export const setNewPassword = async (body: { email: string; code: string; password: string }) =>
  await guarded<undefined>(
    async () => await getApiClient().POST("/v1/identidad/nueva-clave", { body }),
  );

export const startGoogle = async (returnTo: string) =>
  await guarded<{ url: string; challenge: string }>(
    async () =>
      await getApiClient().GET("/v1/identidad/google/iniciar", { params: { query: { returnTo } } }),
  );

export const redeemGoogle = async (body: { verifier: string; challenge: string }) =>
  await guarded<StoredSession>(
    async () => await getApiClient().POST("/v1/identidad/google/canjear", { body }),
  );

/**
 * `POST /v1/legal/aceptar` (idempotente). Con `accessToken` usa ese Bearer; sin él, el de la
 * sesión guardada.
 */
export const acceptLegalDocuments = async (documents: string[], accessToken?: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().POST("/v1/legal/aceptar", {
        body: { documents },
        ...(accessToken === undefined
          ? {}
          : { headers: { Authorization: `Bearer ${accessToken}` } }),
      }),
  );

/** Guarda «novedades por correo»: PATCH parcial que no toca el resto de preferencias. */
export const saveNewsByEmail = async (value: boolean, accessToken: string) =>
  await guarded<unknown>(
    async () =>
      await getApiClient().PATCH("/v1/perfil/yo", {
        body: { preferences: { notifications: { newsByEmail: value } } },
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
  );

import { createApiClient, type ApiClient, type ApiClientOptions } from "@app/contracts/client";
import { appConfig } from "../config";
import { sessionStore, type StoredSession } from "./session";

// Único punto de la app que habla con la red (regla de ESLint `no-restricted-globals`).
// Nunca se registran tokens ni cabeceras de autorización, ni en desarrollo.

type NewPassword = { currentPassword: string; newPassword: string };
export type ChangePasswordResult =
  { ok: true; session: StoredSession } | { ok: false; status: number; code?: string };

/**
 * Plazo de las subidas `multipart/form-data` (fotos de hasta ~1,1 MB y ficheros de reservas de
 * hasta 10 MB): con datos móviles no caben en los 10 s del resto de peticiones.
 */
export const UPLOAD_TIMEOUT_MS = 120_000;

export type AuthedClient = ApiClient & {
  /**
   * El mismo cliente (sesión, Bearer y una sola renovación compartida) con el plazo de las subidas,
   * `UPLOAD_TIMEOUT_MS`.
   */
  uploads: ApiClient;
  /**
   * `cambiar-clave`: manda el token de renovación guardado (`X-Refresh-Token`, obligatorio) y,
   * si va bien, sustituye la sesión guardada por la nueva (la anterior queda invalidada).
   */
  changePassword(body: NewPassword): Promise<ChangePasswordResult>;
};

const RENEW_PATH = "/v1/identidad/renovar";

async function errorCode(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.clone().json()) as { error?: { code?: unknown } };
    return typeof body.error?.code === "string" ? body.error.code : undefined;
  } catch {
    return undefined;
  }
}

function withBearer(request: Request, accessToken: string): Request {
  const headers = new Headers(request.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  return new Request(request, { headers });
}

/**
 * Cliente con `Bearer` y renovación única ante un 401 de una ruta privada (la que lleva Bearer).
 * La renovación usa un cliente aparte, sin interceptor, así que no hay bucles.
 */
export function createAuthedClient(baseUrl: string, options: ApiClientOptions = {}): AuthedClient {
  const plain = createApiClient(baseUrl, options);
  let renewal: Promise<boolean> | undefined;

  /** Renueva la sesión una sola vez aunque lo pidan varias peticiones a la vez. */
  async function renew(failedAccessToken: string): Promise<boolean> {
    const current = await sessionStore.load();
    if (current === null) return false;
    // Otra petición ya renovó mientras esta esperaba.
    if (current.accessToken !== failedAccessToken) return true;
    renewal ??= (async () => {
      try {
        const { data, response } = await plain.POST(RENEW_PATH, {
          body: { refreshToken: current.refreshToken },
        });
        if (data !== undefined) {
          await sessionStore.save(data);
          return true;
        }
        // Solo un 401 prueba que la sesión no vale (incluye la cuenta borrada).
        // 429, 503 o un corte de red no cierran la sesión.
        if (response.status === 401) await sessionStore.clear("expired");
        return false;
      } catch {
        return false;
      } finally {
        renewal = undefined;
      }
    })();
    return await renewal;
  }

  const baseFetch = options.fetch ?? ((request: Request) => fetch(request));

  const authedFetch = async (request: Request): Promise<Response> => {
    const session = await sessionStore.load();
    // La renovación nunca pasa por el interceptor: evita bucles.
    if (new URL(request.url).pathname === RENEW_PATH) return await baseFetch(request);
    const carriesOwnBearer = request.headers.has("Authorization");
    if (session === null || carriesOwnBearer) return await baseFetch(request);

    const first = await baseFetch(withBearer(request.clone(), session.accessToken));
    if (first.status !== 401) return first;
    // Una contraseña actual equivocada también es 401, pero no es una sesión caducada.
    if ((await errorCode(first)) === "INVALID_CREDENTIALS") return first;
    if (!(await renew(session.accessToken))) return first;
    const renewed = await sessionStore.load();
    if (renewed === null) return first;
    return await baseFetch(withBearer(request, renewed.accessToken));
  };

  const client = createApiClient(baseUrl, { ...options, fetch: authedFetch });
  const uploads = createApiClient(baseUrl, {
    ...options,
    timeoutMs: UPLOAD_TIMEOUT_MS,
    fetch: authedFetch,
  });

  async function changePassword(body: NewPassword): Promise<ChangePasswordResult> {
    const session = await sessionStore.load();
    if (session === null) return { ok: false, status: 401, code: "UNAUTHENTICATED" };
    try {
      return await sendChangePassword(session.refreshToken, body);
    } catch {
      // Sin red o petición cortada por el plazo.
      return { ok: false, status: 0 };
    }
  }

  async function sendChangePassword(
    refreshToken: string,
    body: NewPassword,
  ): Promise<ChangePasswordResult> {
    const { data, response, error } = await client.POST("/v1/identidad/cambiar-clave", {
      params: { header: { "x-refresh-token": refreshToken } },
      body,
    });
    if (data === undefined) {
      const code = (error as { error?: { code?: string } } | undefined)?.error?.code;
      return code === undefined
        ? { ok: false, status: response.status }
        : { ok: false, status: response.status, code };
    }
    await sessionStore.save(data);
    return { ok: true, session: data };
  }

  return Object.assign(client, { changePassword, uploads });
}

/**
 * `salir` con el token de renovación que se va a descartar: sin Bearer (el token de acceso puede
 * haber caducado), sin renovación y sin propagar errores. Sin token de renovación no hace nada.
 */
export async function revokeSession(
  baseUrl: string,
  session: StoredSession,
  options: ApiClientOptions = {},
): Promise<void> {
  if (!session.refreshToken) return;
  try {
    await createApiClient(baseUrl, options).POST("/v1/identidad/salir", {
      params: { header: { "x-refresh-token": session.refreshToken } },
    });
  } catch {
    // Sin red: la sesión del proveedor caduca sola.
  }
}

let client: AuthedClient | undefined;

export function apiBaseUrl(): string {
  if (!appConfig.ok) {
    throw new Error(`Configuración inválida: ${appConfig.error.join(", ")}`);
  }
  return appConfig.value.apiUrl;
}

function authedClient(): AuthedClient {
  if (client !== undefined) return client;
  if (process.env.EXPO_PUBLIC_MAQUETA === "1") {
    // Modo maqueta (solo desarrollo web): servidor falso con datos de ejemplo. El `require` va
    // dentro del `if` para que Metro lo elimine, con la maqueta entera, del bundle de producción.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { installMaqueta } = require("../maqueta") as typeof import("../maqueta");
    client = createAuthedClient(apiBaseUrl(), { fetch: installMaqueta().fetch });
  } else {
    client = createAuthedClient(apiBaseUrl());
  }
  return client;
}

export function getApiClient(): ApiClient {
  return authedClient();
}

/** Para las subidas `multipart/form-data`: el mismo cliente con `UPLOAD_TIMEOUT_MS`. */
export function getUploadClient(): ApiClient {
  return authedClient().uploads;
}

/** Para la pantalla de cambiar contraseña (tarea 12): ver `AuthedClient.changePassword`. */
export async function changePassword(body: NewPassword): Promise<ChangePasswordResult> {
  return await authedClient().changePassword(body);
}

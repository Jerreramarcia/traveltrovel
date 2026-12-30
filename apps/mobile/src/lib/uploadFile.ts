import { File } from "expo-file-system";
import { apiBaseUrl } from "./api";
import type { ApiResult } from "./apiResult";
import { sessionStore } from "./session";

// `fetch` de Expo lee el cuerpo entero en memoria; esto manda el fichero leyéndolo del disco.

const codeOf = (body: string): string | undefined => {
  try {
    const code = (JSON.parse(body) as { error?: { code?: unknown } }).error?.code;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
};

/** Segundos de `Retry-After` de la respuesta, si los trae (las cabeceras pueden venir en minúscula). */
function retryAfterOf(headers: Record<string, string> | undefined): number | undefined {
  const entry = Object.entries(headers ?? {}).find(
    ([name]) => name.toLowerCase() === "retry-after",
  );
  const value = Number(entry?.[1]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * `PUT` del fichero `uri` como cuerpo, con la sesión. No renueva la sesión: se llama después de
 * otra petición que ya lo habrá hecho. No lanza: sin red o pasado el plazo, `status` 0.
 * `onProgress` recibe lo enviado, de 0 a 1.
 */
export async function putFile(
  path: string,
  uri: string,
  contentType: string,
  timeoutMs: number,
  onProgress?: (fraction: number) => void,
): Promise<ApiResult<null>> {
  const session = await sessionStore.load();
  if (session === null) return { ok: false, status: 401, code: "UNAUTHENTICATED" };
  const abort = new AbortController();
  const timer = setTimeout(() => {
    abort.abort();
  }, timeoutMs);
  try {
    const sent = await new File(uri).upload(`${apiBaseUrl()}${path}`, {
      httpMethod: "PUT",
      headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": contentType },
      signal: abort.signal,
      ...(onProgress === undefined
        ? {}
        : {
            onProgress: ({ bytesSent, totalBytes }: { bytesSent: number; totalBytes: number }) => {
              if (totalBytes > 0) onProgress(Math.min(bytesSent / totalBytes, 1));
            },
          }),
    });
    if (sent.status >= 200 && sent.status < 300) return { ok: true, data: null };
    const code = codeOf(sent.body);
    const retryAfter = retryAfterOf(sent.headers);
    return {
      ok: false,
      status: sent.status,
      ...(code === undefined ? {} : { code }),
      ...(retryAfter === undefined ? {} : { retryAfter }),
    };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

import type { Environment } from "../../../platform/config.js";

/** Vida del `state`: lo que tarda una persona en completar el consentimiento de Google. */
const STATE_TTL_MS = 10 * 60 * 1000;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

const hmacKey = (secret: string) =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

/**
 * `state` de la vuelta de Google: `returnTo` y caducidad firmados con HMAC-SHA256
 * (`<carga>.<firma>`, ambas en base64url). Va en la URL y no en una cookie (ADR 0003).
 */
export async function signState(secret: string, returnTo: string, nowMs: number): Promise<string> {
  const payload = toBase64Url(
    encoder.encode(JSON.stringify({ r: returnTo, e: nowMs + STATE_TTL_MS })),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(payload),
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Devuelve el `returnTo` si la firma es válida y no ha caducado; si no, `null`. */
export async function verifyState(
  secret: string,
  state: string,
  nowMs: number,
): Promise<string | null> {
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts as [string, string];
  const signatureBytes = fromBase64Url(signature);
  const payloadBytes = fromBase64Url(payload);
  if (!signatureBytes || !payloadBytes) return null;
  // `verify` compara en tiempo constante.
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signatureBytes,
    encoder.encode(payload),
  );
  if (!valid) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(payloadBytes)) as { r?: unknown; e?: unknown };
    if (typeof data.r !== "string" || typeof data.e !== "number" || data.e <= nowMs) return null;
    return data.r;
  } catch {
    return null;
  }
}

const SAFE_URL = /^[\x21-\x7e]+$/;

/**
 * Destinos a los que puede volver la app: `traveltrovel://` siempre; `exp://` y `exps://`
 * (Expo Go) solo fuera de producción. Cualquier otro valor se rechaza (ADR 0003).
 */
export function isAllowedReturnTo(returnTo: string, environment: Environment): boolean {
  if (returnTo.length > 2048 || !SAFE_URL.test(returnTo)) return false;
  const schemes = environment === "production" ? ["traveltrovel"] : ["traveltrovel", "exp", "exps"];
  const scheme = schemes.find((s) => returnTo.startsWith(`${s}://`));
  if (!scheme || returnTo.length === scheme.length + 3) return false;
  try {
    new URL(returnTo);
    return true;
  } catch {
    return false;
  }
}

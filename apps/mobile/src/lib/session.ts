import type { paths } from "@app/contracts/client";
import * as SecureStore from "./secureStore";

/** Forma exacta de `Session` en el contrato (respuesta de `renovar`). */
export type StoredSession =
  paths["/v1/identidad/renovar"]["post"]["responses"][200]["content"]["application/json"];

/** Clave de la sesión guardada (la maqueta la precarga con `seedSecureStore`). */
export const SESSION_KEY = "session.v1";
const KEY = SESSION_KEY;
/** Clave de la marca «términos pendientes» (la maqueta la precarga con `?terminos=pendientes`). */
export const TERMS_KEY = "terms.pending.v1";

/**
 * Marca «términos pendientes» de una persona nueva de Google (R-T11f): sobrevive a un reinicio
 * para que no entre a las pestañas sin haber aceptado. `sessionStore.clear()` la borra siempre.
 */
export const termsMarker = {
  async load(): Promise<boolean> {
    return (await SecureStore.getItemAsync(TERMS_KEY)) === "1";
  },
  async set(): Promise<void> {
    await SecureStore.setItemAsync(TERMS_KEY, "1");
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(TERMS_KEY);
  },
};

/**
 * Por qué se cerró la sesión: `signOut` = la persona cerró sesión (o eliminó la cuenta);
 * `expired` = la sesión dejó de valer (renovación con 401). Lo guardado en el móvil solo se borra
 * con `signOut`.
 */
export type SignOutReason = "signOut" | "expired";
let lastReason: SignOutReason = "expired";

/** Por qué se cerró la última sesión (vale justo después del aviso de `null`). */
export function lastSignOutReason(): SignOutReason {
  return lastReason;
}

type Listener = (session: StoredSession | null) => void;
const listeners = new Set<Listener>();

/** Avisa de cada cambio de la sesión guardada (`null` = sesión cerrada). */
export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(session: StoredSession | null): void {
  listeners.forEach((listener) => {
    listener(session);
  });
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const user = v["user"] as Record<string, unknown> | null | undefined;
  return (
    typeof v["accessToken"] === "string" &&
    typeof v["accessTokenExpiresAt"] === "string" &&
    typeof v["refreshToken"] === "string" &&
    typeof v["isNewUser"] === "boolean" &&
    typeof user === "object" &&
    user !== null &&
    typeof user["id"] === "string" &&
    typeof user["emailVerified"] === "boolean"
  );
}

export const sessionStore = {
  async load(): Promise<StoredSession | null> {
    const raw = await SecureStore.getItemAsync(KEY);
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isStoredSession(parsed)) return parsed;
    } catch {
      // Contenido corrupto: se trata como si no hubiera sesión.
    }
    await SecureStore.deleteItemAsync(KEY);
    return null;
  },
  async save(session: StoredSession): Promise<void> {
    await SecureStore.setItemAsync(KEY, JSON.stringify(session));
    notify(session);
  },
  /** Cierra la sesión guardada; `reason` dice si la cerró la persona (por defecto, caducó). */
  async clear(reason: SignOutReason = "expired"): Promise<void> {
    lastReason = reason;
    await SecureStore.deleteItemAsync(KEY);
    await termsMarker.clear();
    notify(null);
  },
};

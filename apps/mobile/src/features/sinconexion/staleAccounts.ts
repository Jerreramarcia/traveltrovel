import { fileCache } from "./fileCache";
import { kvStore } from "./kvStore";
import { clearAccountData } from "./persistence";

// Cuentas que dejaron de usarse en este móvil. Lo guardado de una cuenta está aislado por su id, así
// que una sesión caducada no borra nada; si la persona no vuelve, esos datos (reservas, fotos, cola
// de gastos) no deben quedarse para siempre. Al arrancar se borra todo lo de una cuenta que no es
// la actual y lleva más de 30 días sin entrar.

/** Pasados estos días sin entrar, se borran los datos de una cuenta que no es la actual. */
export const STALE_ACCOUNT_AFTER = 30 * 24 * 60 * 60 * 1000;

const SEEN_KEY = "accounts.seen.v1";

async function readSeen(): Promise<Map<string, number>> {
  const seen = new Map<string, number>();
  try {
    const parsed: unknown = JSON.parse((await kvStore.getItem(SEEN_KEY)) ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return seen;
    for (const [profileId, at] of Object.entries(parsed)) {
      if (typeof at === "number" && Number.isFinite(at)) seen.set(profileId, at);
    }
  } catch {
    // Lo guardado está roto: se empieza de cero.
  }
  return seen;
}

/**
 * Apunta que `currentProfileId` (si hay sesión) entró ahora y borra los datos de las demás cuentas
 * que llevan más de 30 días sin entrar. Una cuenta con ficheros guardados que no estaba apuntada
 * (de antes de esta limpieza) empieza a contar desde ahora. Nunca lanza: lo que no se pueda borrar
 * se intenta en el próximo arranque.
 */
export async function purgeStaleAccounts(
  currentProfileId: string | null,
  now: number = Date.now(),
): Promise<void> {
  try {
    const seen = await readSeen();
    if (currentProfileId !== null) seen.set(currentProfileId, now);
    for (const profileId of fileCache.accountIds()) {
      if (!seen.has(profileId)) seen.set(profileId, now);
    }
    for (const [profileId, at] of [...seen]) {
      if (profileId === currentProfileId || now - at <= STALE_ACCOUNT_AFTER) continue;
      await clearAccountData(profileId);
      seen.delete(profileId);
    }
    await kvStore.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(seen)));
  } catch {
    // Sin almacén o sin disco: se reintenta al próximo arranque.
  }
}

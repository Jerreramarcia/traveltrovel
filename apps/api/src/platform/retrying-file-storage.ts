import type { FileStorage, PendingDeletions } from "./file-storage.js";

/** Intentos de un borrado y espera tras el primero (200 ms, luego 400 ms). */
const ATTEMPTS = 3;
const BASE_WAIT_MS = 200;
/** Claves apuntadas que se barren al principio de cada borrado. */
const SWEEP_LIMIT = 20;

export type DeleteRetryOptions = {
  /** Dónde apuntar lo que no se pudo borrar. Sin él, tras los intentos el error sale. */
  pending?: PendingDeletions;
  sweepLimit?: number;
  /** Espera entre intentos; solo la sustituyen los tests. */
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * `FileStorage` cuyo `delete` aguanta un fallo pasajero de R2: al principio barre las claves
 * apuntadas de borrados anteriores (sin cron: lo hace el siguiente borrado), reintenta 3 veces con
 * espera corta y, si sigue fallando, apunta la clave para el próximo barrido. La fila del dato ya se
 * borró antes (primero la fila, luego el fichero), así que apuntarla es lo único que falta; si ni
 * eso se puede, sale el error. Nunca se llama dentro de una transacción (`max: 1`).
 */
export function withDeleteRetry(
  storage: FileStorage,
  options: DeleteRetryOptions = {},
): FileStorage {
  const { pending, sweepLimit = SWEEP_LIMIT, sleep = wait } = options;

  async function sweep(): Promise<void> {
    if (!pending) return;
    try {
      for (const key of await pending.take(sweepLimit)) {
        try {
          await storage.delete(key);
          await pending.remove(key);
        } catch {
          // Sigue sin poder borrarse: se queda apuntada para el próximo barrido.
        }
      }
    } catch {
      // La lista no responde: el borrado en curso no depende de ella.
    }
  }

  return {
    put: (key, body, meta) => storage.put(key, body, meta),
    get: (key, range) => storage.get(key, range),
    copy: (fromKey, toKey) => storage.copy(fromKey, toKey),
    deletePrefix: (prefix) => storage.deletePrefix(prefix),
    async delete(key) {
      await sweep();
      let failure: unknown;
      for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
        try {
          await storage.delete(key);
          return;
        } catch (error) {
          failure = error;
          if (attempt < ATTEMPTS) await sleep(BASE_WAIT_MS * attempt);
        }
      }
      if (!pending) throw failure;
      try {
        await pending.add(key);
      } catch {
        throw failure;
      }
    },
  };
}

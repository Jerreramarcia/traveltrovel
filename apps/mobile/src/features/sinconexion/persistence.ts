import type { DehydrateOptions, Query, QueryClient } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { fileCache } from "./fileCache";
import { kvStore } from "./kvStore";

// Caché de TanStack Query guardada en el móvil, una por cuenta: `rq-cache.<profileId>.v1` en el
// almacén clave-valor (SQLite). Solo los datos de los viajes; nunca búsquedas de sitios, el perfil
// ni las fotos elegidas para subir (con su EXIF: viven solo en memoria).

/** Raíces de las claves que se guardan: viajes, grupo, gastos, Cartera y fotos. */
export const PERSISTED_ROOTS = ["viajes", "grupo", "gastos", "cartera", "fotos"] as const;
/** Lo guardado vale 30 días; después se descarta al abrir la app. */
export const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export const cacheKey = (profileId: string) => `rq-cache.${profileId}.v1`;

const isPersistedRoot = (root: unknown) =>
  typeof root === "string" && (PERSISTED_ROOTS as readonly string[]).includes(root);

/** La vista previa de una invitación lleva el token en la clave: no se guarda. */
const isInvitationPreview = (key: readonly unknown[]) =>
  key[0] === "grupo" && key[1] === "invitacion";

export function shouldPersistQuery(query: Pick<Query, "queryKey" | "state">): boolean {
  return (
    query.state.status === "success" &&
    isPersistedRoot(query.queryKey[0]) &&
    !isInvitationPreview(query.queryKey)
  );
}

/** Qué se guarda: las consultas de arriba que fueron bien; las mutaciones, nunca. */
export const dehydrateOptions: DehydrateOptions = {
  shouldDehydrateQuery: shouldPersistQuery,
  shouldDehydrateMutation: () => false,
};

/**
 * Lo guardado no se recoge de la memoria (si no, al recogerse se guardaría la caché sin ello): se
 * olvida al cambiar de cuenta o al perder el viaje. `Infinity` y no 30 días: un temporizador de
 * más de 2^31 ms salta al momento. Se llama antes de pintar nada que consulte.
 */
export function keepPersistedQueries(queryClient: QueryClient): void {
  for (const root of PERSISTED_ROOTS) {
    queryClient.setQueryDefaults([root], { gcTime: Infinity });
  }
}

/** Persistidor de una cuenta. `close()` lo apaga: lo que aún estuviera por escribir se descarta. */
export type AccountPersister = Persister & { close(): void };

export function createPersister(profileId: string): AccountPersister {
  let open = true;
  const persister = createAsyncStoragePersister({
    key: cacheKey(profileId),
    storage: {
      getItem: (key) => kvStore.getItem(key),
      setItem: async (key, value) => {
        if (open) await kvStore.setItem(key, value);
      },
      removeItem: (key) => kvStore.removeItem(key),
    },
  });
  return {
    ...persister,
    close() {
      open = false;
    },
  };
}

/** Clave de una consulta de un viaje concreto (`[raíz, tripId, …]`), o null. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function tripOf(key: readonly unknown[]): string | null {
  const [root, tripId] = key;
  return isPersistedRoot(root) && typeof tripId === "string" && UUID.test(tripId) ? tripId : null;
}

/**
 * Pérdida de acceso: borra la caché y los ficheros de los viajes que ya no están en la lista
 * (te quitaron o se eliminó).
 */
export function forgetMissingTrips(
  queryClient: QueryClient,
  profileId: string,
  tripIds: readonly string[],
): void {
  const keep = new Set(tripIds);
  const gone = new Set<string>();
  for (const query of queryClient.getQueryCache().getAll()) {
    const tripId = tripOf(query.queryKey);
    if (tripId !== null && !keep.has(tripId)) gone.add(tripId);
  }
  for (const tripId of fileCache.tripIds(profileId)) if (!keep.has(tripId)) gone.add(tripId);
  for (const tripId of gone) {
    for (const root of PERSISTED_ROOTS) queryClient.removeQueries({ queryKey: [root, tripId] });
    fileCache.clearTrip(profileId, tripId);
  }
}

type Cleaner = (profileId: string) => Promise<void>;
const cleaners = new Set<Cleaner>();

/**
 * Añade algo más que borrar con los datos de una cuenta (la cola de cambios de gastos de la tarea
 * 12, tras su aviso). Devuelve la baja.
 */
export function addAccountDataCleaner(cleaner: Cleaner): () => void {
  cleaners.add(cleaner);
  return () => {
    cleaners.delete(cleaner);
  };
}

/** Borra del móvil todo lo de una cuenta: su caché, sus ficheros y lo que se haya añadido. */
export async function clearAccountData(profileId: string): Promise<void> {
  fileCache.clear(profileId);
  await kvStore.removeItem(cacheKey(profileId));
  await Promise.allSettled(
    [...cleaners].map(async (cleaner) => {
      await cleaner(profileId);
    }),
  );
}

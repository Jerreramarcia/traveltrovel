import type { DehydrateOptions, Query, QueryClient } from "@tanstack/react-query";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { SignOutReason } from "../../lib/session";
import { fileCache } from "./fileCache";
import { kvStore } from "./kvStore";

// Caché de TanStack Query guardada en el móvil, una por cuenta: `rq-cache.<profileId>.v1` en el
// almacén clave-valor (SQLite). Solo los datos de los viajes; nunca búsquedas de sitios, el perfil
// ni las fotos elegidas para subir (con su EXIF: viven solo en memoria).

/** Raíces de las claves que se guardan: viajes, grupo, gastos, Cartera y fotos (`[raíz, tripId, …]`). */
export const PERSISTED_ROOTS = ["viajes", "grupo", "gastos", "cartera", "fotos"] as const;
/**
 * Raíces de la cuenta, `[raíz, cuentaId, …]`: los planes guardados (`guardados`) y, de `planes`, solo
 * la ficha de los guardados. No son de un viaje: su segundo elemento es la cuenta.
 */
export const ACCOUNT_ROOTS = ["guardados", "planes"] as const;
/** Todas las raíces cuyas consultas viven en la caché guardada (y se olvidan al cambiar de cuenta). */
export const ALL_PERSISTED_ROOTS = [...PERSISTED_ROOTS, ...ACCOUNT_ROOTS] as const;
/** Lo guardado vale 30 días; después se descarta al abrir la app. */
export const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export const cacheKey = (profileId: string) => `rq-cache.${profileId}.v1`;

/**
 * Versión de la forma de lo guardado (el `buster` de TanStack Query): una caché con otra se
 * descarta. Nunca la versión de la app: cada actualización de la tienda borraría lo que se ve sin
 * conexión. Se sube solo cuando cambia la forma de los datos guardados (claves o respuestas).
 */
export const CACHE_SCHEMA_VERSION = "v1";

const isPersistedRoot = (root: unknown) =>
  typeof root === "string" && (PERSISTED_ROOTS as readonly string[]).includes(root);

const isAccountRoot = (root: unknown) =>
  typeof root === "string" && (ACCOUNT_ROOTS as readonly string[]).includes(root);

/**
 * De la cuenta se guarda lo guardado (`guardados`) y la ficha de un plan solo si está guardado
 * (`saved`): lo que se mira en Descubrir o Buscar no se guarda.
 */
function isSavedPlansQuery(query: Pick<Query, "queryKey" | "state">): boolean {
  const [root, , kind] = query.queryKey;
  if (root === "guardados") return true;
  return (
    root === "planes" &&
    kind === "plan" &&
    (query.state.data as { saved?: unknown } | undefined)?.saved === true
  );
}

/**
 * Nunca se guarda lo que lleva el token de una invitación: la vista previa (el token va en la
 * clave) ni las invitaciones de un viaje (sus URLs lo llevan).
 */
const isInvitation = (key: readonly unknown[]) =>
  key[0] === "grupo" && (key[1] === "invitacion" || key[2] === "invitaciones");

/** Fallo de red (`ApiFailure` con estado 0): no dice nada de los datos, que siguen valiendo. */
const isNetworkFailure = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { status?: unknown }).status === 0;

/**
 * Se guarda toda consulta de esas raíces que tenga datos, aunque su última recarga fallara por la
 * red: si no, un viaje mirado sin red desaparecería de lo guardado al siguiente guardado. Si falló
 * con una respuesta (p. ej. 404: otra persona borró la reserva), no se guarda: lo guardado no
 * puede enseñar como presente algo que ya no existe.
 */
export function shouldPersistQuery(query: Pick<Query, "queryKey" | "state">): boolean {
  return (
    query.state.data !== undefined &&
    (query.state.status !== "error" || isNetworkFailure(query.state.error)) &&
    (isPersistedRoot(query.queryKey[0]) || isAccountRoot(query.queryKey[0])) &&
    (!isAccountRoot(query.queryKey[0]) || isSavedPlansQuery(query)) &&
    !isInvitation(query.queryKey)
  );
}

/** Qué se guarda: las consultas de arriba con datos; las mutaciones, nunca. */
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
  for (const root of [...PERSISTED_ROOTS, "guardados"]) {
    queryClient.setQueryDefaults([root], { gcTime: Infinity });
  }
  // De `planes` solo la ficha de un plan guardado (`["planes", cuenta, "plan", id]`): lo que se mira
  // en Descubrir o Buscar se recoge de la memoria como siempre. La clave lleva la cuenta en medio, y
  // un valor por defecto no admite comodín: se marca la consulta cuando se sabe que está guardada.
  queryClient.getQueryCache().subscribe((event) => {
    const { query } = event;
    const [root] = query.queryKey as readonly unknown[];
    if (root !== "planes" || query.gcTime === Infinity || !isSavedPlansQuery(query)) return;
    query.setOptions({ ...query.options, gcTime: Infinity });
    // El recogido ya estaba programado con el tiempo de antes: se reprograma con el nuevo.
    (query as unknown as { scheduleGc: () => void }).scheduleGc();
  });
}

/**
 * Lo guardado se restaura como bueno: una consulta con datos cuya última recarga falló por la red
 * se guarda con sus datos y sin el error (el error no sobrevive a JSON y taparía los datos al
 * restaurar).
 */
function asSaved(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.map((query) =>
    query.state.status === "error" && query.state.data !== undefined
      ? {
          ...query,
          state: {
            ...query.state,
            status: "success" as const,
            error: null,
            fetchFailureCount: 0,
            fetchFailureReason: null,
          },
        }
      : query,
  );
  return { ...client, clientState: { ...client.clientState, queries } };
}

/** Persistidor de una cuenta. `close()` lo apaga: lo que aún estuviera por escribir se descarta. */
export type AccountPersister = Persister & { close(): void };

export function createPersister(profileId: string): AccountPersister {
  let open = true;
  const persister = createAsyncStoragePersister({
    key: cacheKey(profileId),
    serialize: (client) => JSON.stringify(asSaved(client)),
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

/**
 * Algo más que atender cuando se cierra la sesión de una cuenta (la cola de cambios de gastos de la
 * tarea 12). Con `signOut` sus datos se borran; con `expired` la app no borra nada (lo guardado
 * sigue aislado por la cuenta y vuelve si entra la misma): el limpiador decide qué conserva.
 */
export type Cleaner = (profileId: string, reason: SignOutReason) => Promise<void>;
const cleaners = new Set<Cleaner>();

/** Añade un limpiador (ver `Cleaner`). Devuelve la baja. */
export function addAccountDataCleaner(cleaner: Cleaner): () => void {
  cleaners.add(cleaner);
  return () => {
    cleaners.delete(cleaner);
  };
}

/**
 * Se cerró la sesión de una cuenta. Si la cerró la persona (`signOut`), borra del móvil su caché y
 * sus ficheros; si caducó, los conserva. Avisa siempre a los limpiadores, con el motivo.
 */
export async function accountSignedOut(profileId: string, reason: SignOutReason): Promise<void> {
  if (reason === "signOut") {
    fileCache.clear(profileId);
    await kvStore.removeItem(cacheKey(profileId));
  }
  await Promise.allSettled(
    [...cleaners].map(async (cleaner) => {
      await cleaner(profileId, reason);
    }),
  );
}

/** Borra del móvil todo lo de una cuenta: su caché, sus ficheros y lo de los limpiadores. */
export async function clearAccountData(profileId: string): Promise<void> {
  await accountSignedOut(profileId, "signOut");
}

import { dehydrate, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore, type StoredSession } from "../../lib/session";
import { SessionProvider } from "../identidad";
import { OfflineProvider } from "./OfflineProvider";
import { CACHE_SCHEMA_VERSION, cacheKey, dehydrateOptions } from "./persistence";
import type { OfflineSources } from "./prefetch";

// Utilidades de los tests sin conexión. La red, el almacén clave-valor y el disco son los falsos
// de `jest.setup.tsx`; la sesión necesita el almacén seguro en memoria (`secureStoreMock`).

type FakeKv = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  clear(): Promise<void>;
};

export { diskFiles, resetDisk, setNetwork } from "../../lib/offlineTesting";

/** El almacén clave-valor falso (`expo-sqlite/kv-store`). */
export const kvStore = (): FakeKv =>
  jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

/** Lo que hay guardado en la caché de una cuenta (texto, para buscar nombres). */
export async function persistedText(profileId: string): Promise<string | null> {
  return await kvStore().getItem(cacheKey(profileId));
}

/** Deja en el móvil la caché de una cuenta con lo que `fill` meta en un cliente. */
export async function seedPersistedCache(
  profileId: string,
  fill: (client: QueryClient) => unknown,
  {
    buster = CACHE_SCHEMA_VERSION,
    timestamp = Date.now(),
  }: { buster?: string; timestamp?: number } = {},
): Promise<void> {
  const client = new QueryClient();
  await fill(client);
  const persisted = { buster, timestamp, clientState: dehydrate(client, dehydrateOptions) };
  await kvStore().setItem(cacheKey(profileId), JSON.stringify(persisted));
  client.clear();
}

/**
 * Pinta `ui` como la raíz de la app: react-query, la sesión dada (o ninguna) y `OfflineProvider`.
 */
export async function renderWithOffline(
  ui: ReactElement,
  {
    session = null,
    sources,
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  }: { session?: StoredSession | null; sources?: OfflineSources; client?: QueryClient } = {},
) {
  await sessionStore.clear();
  if (session !== null) await sessionStore.save(session);
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <OfflineProvider {...(sources === undefined ? {} : { sources })}>{ui}</OfflineProvider>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

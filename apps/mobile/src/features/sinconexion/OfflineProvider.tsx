import { IsRestoringProvider, useQueryClient } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from "@tanstack/react-query-persist-client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useSession } from "../identidad";
import { lastSignOutReason } from "../../lib/session";
import { connectQueryNetwork, getNetwork, useIsOnline, useIsWifi } from "./network";
import {
  accountSignedOut,
  CACHE_MAX_AGE,
  CACHE_SCHEMA_VERSION,
  createPersister,
  dehydrateOptions,
  forgetMissingTrips,
  keepPersistedQueries,
  ALL_PERSISTED_ROOTS,
} from "./persistence";
import { type OfflineSources, prefetchOfflineTrips } from "./prefetch";
import { purgeStaleAccounts } from "./staleAccounts";

/**
 * Caché guardada en el móvil por cuenta. Va dentro del `QueryClientProvider` y del
 * `SessionProvider` (hace el papel de `PersistQueryClientProvider`, que solo restaura una vez y no
 * puede cambiar de almacén al cambiar de cuenta):
 * - hasta saber de quién es la sesión no restaura nada, y restaura solo el almacén de esa cuenta;
 *   mientras restaura, las consultas esperan (`IsRestoringProvider`);
 * - al cambiar de cuenta, apaga el almacén anterior y olvida de la memoria sus datos antes de
 *   abrir el nuevo; al cerrar sesión la persona borra del móvil los datos de la cuenta (si la
 *   sesión caduca, se conservan, aislados por la cuenta: `accountSignedOut`);
 * - conecta TanStack Query con la red del móvil (`connectQueryNetwork`);
 * - con red, al abrir la app y al volver la red, baja los viajes de los próximos días;
 * - si la lista de viajes ya no trae uno guardado, borra su caché y sus ficheros.
 */
export function OfflineProvider({
  children,
  sources,
}: {
  children: ReactNode;
  /** Lo que se baja por adelantado (lo compone la raíz de la app). Sin él, no se baja nada. */
  sources?: OfflineSources;
}) {
  const queryClient = useQueryClient();
  // Antes de pintar nada que consulte: lo guardado no se recoge de la memoria a los 5 minutos.
  useState(() => {
    keepPersistedQueries(queryClient);
    return null;
  });
  // También antes de pintar nada que consulte (cada consulta fija su modo de red al crearse): sin
  // red, lo que tiene datos espera en vez de fallar.
  const disconnect = useRef<(() => void) | null>(null);
  disconnect.current ??= connectQueryNetwork(queryClient);
  useEffect(() => {
    disconnect.current ??= connectQueryNetwork(queryClient);
    return () => {
      disconnect.current?.();
      disconnect.current = null;
    };
  }, [queryClient]);
  const { status, session } = useSession();
  const profileId = status === "signedIn" ? (session?.user.id ?? null) : null;
  const [restored, setRestored] = useState<string | null>(null);
  const previous = useRef<string | null>(null);
  const online = useIsOnline();
  const wifi = useIsWifi();

  useEffect(() => {
    if (status === "loading") return;
    // Al arrancar (y al cambiar de cuenta): se borran los datos de las cuentas que no vuelven.
    if (previous.current === null) void purgeStaleAccounts(profileId);
    const before = previous.current;
    previous.current = profileId;
    if (before !== null && before !== profileId) {
      for (const root of ALL_PERSISTED_ROOTS) queryClient.removeQueries({ queryKey: [root] });
      if (profileId === null) void accountSignedOut(before, lastSignOutReason());
    }
    if (profileId === null) return;
    let active = true;
    let unsubscribe: () => void = () => undefined;
    const persister = createPersister(profileId);
    // Una caché con otra forma de lo guardado se descarta (nunca por la versión de la app).
    const buster = CACHE_SCHEMA_VERSION;
    const options = { queryClient, persister, maxAge: CACHE_MAX_AGE, buster, dehydrateOptions };
    void persistQueryClientRestore(options)
      .catch(() => undefined)
      .finally(() => {
        if (!active) return;
        unsubscribe = persistQueryClientSubscribe(options);
        setRestored(profileId);
      });
    return () => {
      active = false;
      unsubscribe();
      persister.close();
    };
  }, [status, profileId, queryClient]);

  const ready = profileId !== null && restored === profileId;

  // Pérdida de acceso: cada vez que la lista de viajes llega (o cambia en la caché).
  useEffect(() => {
    if (!ready) return;
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      const query: { queryKey: readonly unknown[]; state: { data: unknown } } = event.query;
      const data = query.state.data;
      if (query.queryKey.length !== 1 || query.queryKey[0] !== "viajes" || !Array.isArray(data)) {
        return;
      }
      const ids = (data as { id: string }[]).map((trip) => trip.id);
      // Fuera del aviso de la caché: no se quitan consultas mientras se notifica.
      void Promise.resolve().then(() => {
        forgetMissingTrips(queryClient, profileId, ids);
      });
    });
  }, [ready, profileId, queryClient]);

  // Descarga por adelantado: al abrir la app (ya restaurada) y al volver la red o el wifi.
  useEffect(() => {
    if (!ready || sources === undefined || !online) return;
    let active = true;
    void prefetchOfflineTrips(queryClient, {
      wifi: getNetwork().wifi,
      profileId,
      sources,
      isActive: () => active,
    });
    return () => {
      active = false;
    };
  }, [ready, profileId, sources, online, wifi, queryClient]);

  return <IsRestoringProvider value={profileId !== null && !ready}>{children}</IsRestoringProvider>;
}

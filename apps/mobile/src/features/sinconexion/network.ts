import NetInfo, { type NetInfoState, NetInfoStateType } from "@react-native-community/netinfo";
import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

// Estado de la red del móvil (NetInfo), compartido por toda la app. Mientras NetInfo no ha dicho
// nada se cuenta con red: no se avisa de un corte que no se sabe si existe.

export type Network = { online: boolean; wifi: boolean };

/** Con red: conectado y sin saber que internet no responde (`isInternetReachable` puede ser null). */
export function isOnline(
  state: Pick<NetInfoState, "isConnected" | "isInternetReachable">,
): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

function toNetwork(state: NetInfoState): Network {
  const online = isOnline(state);
  return { online, wifi: online && state.type === NetInfoStateType.wifi };
}

let current: Network = { online: true, wifi: false };
/** La maqueta (solo web) enseña el estado sin red con `?red=no`. */
let forcedOffline = false;
const listeners = new Set<() => void>();
let stopNetInfo: (() => void) | null = null;

function publish(next: Network): void {
  if (next.online === current.online && next.wifi === current.wifi) return;
  current = next;
  listeners.forEach((listener) => {
    listener();
  });
}

/** Publica un estado de NetInfo (el de su aviso o el de `NetInfo.refresh()`). */
export function showNetwork(state: NetInfoState): void {
  publish(forcedOffline ? { online: false, wifi: false } : toNetwork(state));
}

function startListening(): void {
  if (stopNetInfo !== null) return;
  stopNetInfo = NetInfo.addEventListener(showNetwork);
}

/** Estado de la red ahora mismo. */
export function getNetwork(): Network {
  startListening();
  return current;
}

/** Avisa de cada cambio de la red. Devuelve la baja. */
export function subscribeNetwork(listener: () => void): () => void {
  startListening();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Solo para la maqueta: la app se comporta como sin red aunque la haya. */
export function forceOffline(): void {
  forcedOffline = true;
  startListening();
  publish({ online: false, wifi: false });
}

/** ¿Hay red? Se vuelve a pintar al cortarse o volver. */
export function useIsOnline(): boolean {
  return useSyncExternalStore(subscribeNetwork, () => getNetwork().online);
}

/** ¿Hay wifi (con red)? Las miniaturas de las fotos solo se guardan con wifi. */
export function useIsWifi(): boolean {
  return useSyncExternalStore(subscribeNetwork, () => getNetwork().wifi);
}

/**
 * TanStack Query con la red del móvil (en React Native, sin esto, siempre cree que hay red):
 * - sin red, una consulta que ya tiene datos (guardados o de antes) se queda en pausa con ellos, en
 *   vez de fallar y taparlos con un error; al volver la red se reanuda sola;
 * - una consulta sin nada que enseñar se intenta igual (`networkMode: "always"`) y falla como
 *   siempre, con su aviso y «Reintentar»: no se queda cargando para siempre (p. ej. el perfil al
 *   abrir la app sin red);
 * - las mutaciones tampoco esperan a la red: fallan al momento, como antes.
 * Una consulta que fija su propio `networkMode` lo conserva. Devuelve la baja.
 */
export function connectQueryNetwork(queryClient: QueryClient): () => void {
  onlineManager.setEventListener((setOnline) => {
    setOnline(getNetwork().online);
    return subscribeNetwork(() => {
      setOnline(getNetwork().online);
    });
  });
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaults,
    mutations: { ...defaults.mutations, networkMode: "always" },
  });
  const defaultQueryOptions = queryClient.defaultQueryOptions.bind(queryClient);
  queryClient.defaultQueryOptions = (options) => {
    const defaulted = defaultQueryOptions(options);
    if (defaulted.networkMode !== undefined) return defaulted;
    const cached = queryClient.getQueryCache().get(defaulted.queryHash);
    return { ...defaulted, networkMode: cached?.state.data === undefined ? "always" : "online" };
  };
  return () => {
    queryClient.defaultQueryOptions = defaultQueryOptions;
    queryClient.setDefaultOptions(defaults);
    // Fuera de la app (tests) se vuelve a «siempre hay red», lo de React Native por defecto.
    onlineManager.setEventListener((setOnline) => {
      setOnline(true);
      return () => undefined;
    });
  };
}

import NetInfo, { type NetInfoState, NetInfoStateType } from "@react-native-community/netinfo";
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

function startListening(): void {
  if (stopNetInfo !== null) return;
  stopNetInfo = NetInfo.addEventListener((state) => {
    publish(forcedOffline ? { online: false, wifi: false } : toNetwork(state));
  });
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

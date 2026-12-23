// Fábrica de `jest.mock("@react-native-community/netinfo", ...)`: una red falsa que los tests
// cortan y devuelven con `__setState` (ver `setNetwork` en `features/sinconexion/testing.ts`).

type FakeState = {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
  type: string;
};
type Listener = (state: FakeState) => void;

export function netInfoMock() {
  let state: FakeState = { isConnected: true, isInternetReachable: true, type: "wifi" };
  const listeners = new Set<Listener>();
  const addEventListener = (listener: Listener) => {
    listeners.add(listener);
    // Como NetInfo: el estado actual llega nada más suscribirse.
    listener(state);
    return () => {
      listeners.delete(listener);
    };
  };
  const fetch = jest.fn(() => Promise.resolve(state));
  const refresh = jest.fn(() => Promise.resolve(state));
  const api = { addEventListener, fetch, refresh };
  const NetInfoStateType = { unknown: "unknown", none: "none", cellular: "cellular", wifi: "wifi" };
  return {
    __esModule: true,
    default: api,
    ...api,
    NetInfoStateType,
    __setState(next: Partial<FakeState>) {
      state = { ...state, ...next };
      listeners.forEach((listener) => {
        listener(state);
      });
    },
  };
}

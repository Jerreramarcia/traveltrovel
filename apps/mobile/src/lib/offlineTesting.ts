import { act } from "@testing-library/react-native";

// Red y disco falsos de los tests (los de `jest.setup.tsx`), para cualquier feature. Los tests de
// `sinconexion` tienen además sus propias utilidades en `features/sinconexion/testing.tsx`.

type FakeNetInfo = { __setState(state: object): void };
type FakeDisk = { __files(): string[]; __reset(): void };

/** Corta o devuelve la red (por defecto, con red el wifi va con ella). */
export async function setNetwork({
  online,
  wifi = online,
}: {
  online: boolean;
  wifi?: boolean;
}): Promise<void> {
  const netInfo = jest.requireMock<FakeNetInfo>("@react-native-community/netinfo");
  await act(async () => {
    await Promise.resolve();
    netInfo.__setState({
      isConnected: online,
      isInternetReachable: online,
      type: !online ? "none" : wifi ? "wifi" : "cellular",
    });
  });
}

/** Ficheros que hay en el disco falso. */
export const diskFiles = (): string[] => jest.requireMock<FakeDisk>("expo-file-system").__files();

export const resetDisk = (): void => {
  jest.requireMock<FakeDisk>("expo-file-system").__reset();
};

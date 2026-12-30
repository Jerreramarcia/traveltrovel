import { useState } from "react";
import { View } from "react-native";

// Fábrica de `jest.mock("react-native-reanimated", …)`: solo lo que usa la app (el zoom del visor).
// El sustituto de la librería carga la de verdad, que en Jest no arranca. Las animaciones no corren:
// los tests miran el estado, no la transformación.
export function reanimatedMock() {
  const useSharedValue = <T,>(initial: T) =>
    useState(() => {
      let value = initial;
      return {
        get: () => value,
        set: (next: T) => {
          value = next;
        },
      };
    })[0];
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: <T,>(component: T) => component },
    useSharedValue,
    useAnimatedStyle: (style: () => object) => style(),
    // `react-native-gesture-handler` lo llama al componer gestos aunque corran en JS.
    useComposedEventHandler: () => undefined,
    isSharedValue: () => false,
  };
}

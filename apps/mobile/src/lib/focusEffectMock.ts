import { useEffect } from "react";

/**
 * Doble de `useFocusEffect` de Expo Router para los tests de pantallas: el efecto corre al
 * montarse (el primer foco) y no hay más focos.
 */
export function useFocusEffectMock(effect: () => undefined | (() => void)): void {
  useEffect(effect, [effect]);
}

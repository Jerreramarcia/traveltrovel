import { useEffect } from "react";

const effects = new Set<() => undefined | (() => void)>();

/**
 * Doble de `useFocusEffect` de Expo Router para los tests de pantallas: el efecto corre al
 * montarse (el primer foco). `refocus()` lo vuelve a correr, como al volver a la pantalla.
 */
export function useFocusEffectMock(effect: () => undefined | (() => void)): void {
  useEffect(() => {
    effects.add(effect);
    const cleanup = effect();
    return () => {
      effects.delete(effect);
      cleanup?.();
    };
  }, [effect]);
}

/** Nuevo foco de las pantallas montadas. */
export function refocus(): void {
  for (const effect of effects) effect();
}

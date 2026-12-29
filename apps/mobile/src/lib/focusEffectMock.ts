import { useEffect } from "react";

const effects = new Set<() => undefined | (() => void)>();
const cleanups = new Map<() => undefined | (() => void), () => void>();

/**
 * Doble de `useFocusEffect` de Expo Router para los tests de pantallas: el efecto corre al
 * montarse (el primer foco). `refocus()` lo vuelve a correr, como al volver a la pantalla.
 */
export function useFocusEffectMock(effect: () => undefined | (() => void)): void {
  useEffect(() => {
    effects.add(effect);
    const cleanup = effect();
    if (cleanup) cleanups.set(effect, cleanup);
    return () => {
      effects.delete(effect);
      cleanups.get(effect)?.();
      cleanups.delete(effect);
    };
  }, [effect]);
}

/** Nuevo foco de las pantallas montadas. */
export function refocus(): void {
  for (const effect of effects) {
    const cleanup = effect();
    if (cleanup) cleanups.set(effect, cleanup);
  }
}

/** Las pantallas montadas pierden el foco sin desmontarse (se abre otra encima). */
export function blur(): void {
  for (const cleanup of cleanups.values()) cleanup();
  cleanups.clear();
}

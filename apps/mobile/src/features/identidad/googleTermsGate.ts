import { useSyncExternalStore } from "react";

// Mientras una persona nueva de Google decide si acepta los términos, la sesión ya está
// guardada (para poder cerrarla si se arrepiente) pero no hay que dejarla pasar a las pestañas.
let pending = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function beginGoogleTerms(): void {
  pending = true;
  emit();
}

export function resolveGoogleTerms(): void {
  pending = false;
  emit();
}

export function isGoogleTermsPending(): boolean {
  return pending;
}

export function useGoogleTermsPending(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
  );
}

import { useSyncExternalStore } from "react";
import { termsMarker } from "../../lib/session";

// Mientras una persona nueva de Google decide si acepta los términos, la sesión ya está
// guardada (para poder cerrarla si se arrepiente) pero no hay que dejarla pasar a las pestañas.
// El estado vive en memoria y se respalda con una marca en el almacén seguro (R-T11f), que
// `SessionProvider` vuelve a leer al arrancar.
let pending = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
  pending = value;
  listeners.forEach((listener) => {
    listener();
  });
}

/** Persiste la marca y activa la puerta. Llamar antes de `signIn`. */
export async function beginGoogleTerms(): Promise<void> {
  await termsMarker.set();
  set(true);
}

/** Desactiva la puerta y borra la marca. */
export async function resolveGoogleTerms(): Promise<void> {
  set(false);
  await termsMarker.clear();
}

/** Solo memoria: lo usa `SessionProvider` al arrancar o al perder la sesión. */
export function hydrateGoogleTerms(value: boolean): void {
  if (pending !== value) set(value);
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

import type { Href } from "expo-router";

// Destino al que volver tras entrar o crear la cuenta (la invitación que lo pidió). Solo en
// memoria del módulo: no sobrevive a un reinicio de la app, y no hace falta.
let target: Href | null = null;

/** Guarda (o borra, con `null`) el destino de después del acceso. */
export function setPostLoginTarget(href: Href | null): void {
  target = href;
}

/** Lee el destino guardado y lo borra: sirve una sola vez. */
export function takePostLoginTarget(): Href | null {
  const href = target;
  target = null;
  return href;
}

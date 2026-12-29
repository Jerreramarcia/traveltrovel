import type { Href } from "expo-router";

/** La pantalla del asistente donde se retoma un borrador que se quedó en `step`. */
export function stepHref(planId: string, step: number): Href {
  const screen = step >= 4 ? "revisar" : step === 3 ? "paradas" : "detalles";
  return `/publicar/${planId}/${screen}` as Href;
}

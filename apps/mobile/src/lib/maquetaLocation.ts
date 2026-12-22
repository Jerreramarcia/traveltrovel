/**
 * Modo maqueta (solo desarrollo web): `?ubicacion=denegada` simula el permiso de ubicación negado,
 * para ver «Hoy» sin permiso. El `require` va dentro del `if` para que Metro lo elimine, con la
 * maqueta entera, del bundle de producción.
 */
export function maquetaLocationDenied(): boolean {
  if (process.env.EXPO_PUBLIC_MAQUETA === "1") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("../maqueta/seed") as typeof import("../maqueta/seed")).maquetaOptions()
      .ubicacionDenegada;
  }
  return false;
}

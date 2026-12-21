import { maquetaOptions } from "./seed";
import { createMaquetaServer } from "./server";

/** Cadena que nunca debe aparecer en el bundle de producción (`pnpm check:maqueta`). */
export const MAQUETA_CENTINELA = "MAQUETA_CENTINELA_7f3a";

/**
 * Instala el servidor falso de la maqueta: devuelve un `fetch` que responde con los datos de
 * ejemplo. Solo se carga con `EXPO_PUBLIC_MAQUETA=1` (ver `lib/api.ts`).
 */
export function installMaqueta(): { fetch: typeof fetch } {
  console.info(`[${MAQUETA_CENTINELA}] modo maqueta: servidor falso y datos de ejemplo`);
  const server = createMaquetaServer(new Date(), { sinViajes: maquetaOptions().sinViajes });
  return {
    fetch: async (input, init) => await server(new Request(input, init)),
  };
}

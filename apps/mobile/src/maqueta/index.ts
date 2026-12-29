import { maquetaOptions } from "./seed";
import { createMaquetaServer } from "./server";

/** Cadena que nunca debe aparecer en el bundle de producción (`pnpm check:maqueta`). */
export const MAQUETA_CENTINELA = "MAQUETA_CENTINELA_7f3a";

const requestUrl = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/**
 * Instala el servidor falso de la maqueta: devuelve un `fetch` que responde con los datos de
 * ejemplo. Solo se carga con `EXPO_PUBLIC_MAQUETA=1` (ver `lib/api.ts`).
 */
export function installMaqueta(): { fetch: typeof fetch } {
  console.info(`[${MAQUETA_CENTINELA}] modo maqueta: servidor falso y datos de ejemplo`);
  const options = maquetaOptions();
  const server = createMaquetaServer(new Date(), {
    sinViajes: options.sinViajes,
    errorServidor: options.error === "servidor",
    revisor: options.revisor,
  });
  return {
    fetch: async (input, init) => {
      // `?error=red`: la petición no llega, como sin conexión (salvo el estado del sistema).
      if (options.error === "red" && !requestUrl(input).includes("/v1/sistema/")) {
        throw new TypeError("Sin red (simulada por la maqueta)");
      }
      return await server(new Request(input, init));
    },
  };
}

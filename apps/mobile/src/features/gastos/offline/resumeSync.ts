import type { QueryClient } from "@tanstack/react-query";
import { syncOutbox } from "./syncOutbox";

/** Espera tras un 429 sin `Retry-After`: el periodo del límite de la API. */
export const RATE_LIMIT_WAIT_S = 60;

// Un solo temporizador para toda la app: la raíz (`ExpensesOutboxSync`) y los cambios hechos desde
// una pantalla (`useChange`) lo comparten, así que un 429 nunca deja dos reanudaciones.
let resume: ReturnType<typeof setTimeout> | undefined;

/** Quita la reanudación programada (al desmontar la raíz, al cerrar sesión o al cortarse la red). */
export function cancelResume(): void {
  clearTimeout(resume);
  resume = undefined;
}

/** Programa volver a enviar la cola pasado `Retry-After` (o 60 s). Sustituye a la anterior. */
export function scheduleResume(
  profileId: string,
  queryClient: QueryClient,
  retryAfter: number | undefined,
): void {
  cancelResume();
  resume = setTimeout(
    () => {
      resume = undefined;
      startSync(profileId, queryClient);
    },
    (retryAfter ?? RATE_LIMIT_WAIT_S) * 1000,
  );
}

/** Envía la cola de la cuenta; si topa con el 429, programa su reanudación. */
export function startSync(profileId: string, queryClient: QueryClient): void {
  void syncOutbox(profileId, {
    queryClient,
    onRateLimited: (retryAfter) => {
      scheduleResume(profileId, queryClient, retryAfter);
    },
  });
}

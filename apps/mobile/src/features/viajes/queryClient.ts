import { QueryClient } from "@tanstack/react-query";
import { ApiFailure } from "./useTrips";

const MAX_NETWORK_RETRIES = 2;

/**
 * Solo se repite lo que no llegó a la API (estado 0: sin red). Cualquier respuesta con estado
 * (400, 404, 429, 503…) es definitiva: repetirla gasta cupo, golpea al geocodificador varias veces y
 * retrasa el aviso.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < MAX_NETWORK_RETRIES && error instanceof ApiFailure && error.status === 0;
}

/** El cliente de la app: consultas con `shouldRetry`, mutaciones sin reintentos. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: shouldRetry }, mutations: { retry: false } },
  });
}

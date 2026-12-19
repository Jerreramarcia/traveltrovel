import type { paths } from "@app/contracts/client";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getApiClient } from "../../lib/api";

export type SystemStatus =
  paths["/v1/sistema/estado"]["get"]["responses"][200]["content"]["application/json"];

const FIVE_MINUTES_MS = 5 * 60 * 1000;
// Un estado degradado debe poder recuperarse pronto, así que caduca antes.
const DEGRADED_STALE_MS = 30 * 1000;

async function fetchSystemStatus(signal: AbortSignal): Promise<SystemStatus> {
  const { data, error, response } = await getApiClient().GET("/v1/sistema/estado", { signal });
  if (data !== undefined) return data;
  // El tipo dice objeto, pero en ejecución el cuerpo puede ser texto o estar vacío.
  const body: unknown = error;
  // 503 trae un estado válido ("degraded"): no es un fallo de la consulta.
  // El cuerpo puede no ser un objeto (texto o vacío): sin la guarda, `in` lanzaría un TypeError.
  if (response.status === 503 && typeof body === "object" && body !== null && "status" in body) {
    return body as SystemStatus;
  }
  throw new Error(`GET /v1/sistema/estado respondió ${String(response.status)}`);
}

export function useSystemStatus(): UseQueryResult<SystemStatus> {
  return useQuery({
    queryKey: ["sistema", "estado"],
    queryFn: ({ signal }) => fetchSystemStatus(signal),
    retry: 1,
    staleTime: (query) =>
      query.state.data?.status === "degraded" ? DEGRADED_STALE_MS : FIVE_MINUTES_MS,
  });
}

import type { paths } from "@app/contracts/client";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getApiClient } from "../../lib/api";

export type SystemStatus =
  paths["/v1/sistema/estado"]["get"]["responses"][200]["content"]["application/json"];

const FIVE_MINUTES_MS = 5 * 60 * 1000;

async function fetchSystemStatus(signal: AbortSignal): Promise<SystemStatus> {
  const { data, error, response } = await getApiClient().GET("/v1/sistema/estado", { signal });
  if (data !== undefined) return data;
  // 503 trae un estado válido ("degraded"): no es un fallo de la consulta.
  if (response.status === 503 && "status" in error) return error;
  throw new Error(`GET /v1/sistema/estado respondió ${String(response.status)}`);
}

export function useSystemStatus(): UseQueryResult<SystemStatus> {
  return useQuery({
    queryKey: ["sistema", "estado"],
    queryFn: ({ signal }) => fetchSystemStatus(signal),
    retry: 1,
    staleTime: FIVE_MINUTES_MS,
  });
}

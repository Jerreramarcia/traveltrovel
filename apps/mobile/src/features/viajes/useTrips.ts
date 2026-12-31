import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import type { OfflineTripPrefetch } from "../sinconexion";
import {
  addStop,
  archiveTrip,
  createTrip,
  deleteStop,
  deleteTrip,
  getTrip,
  getTravel,
  listTrips,
  moveStop,
  patchStop,
  patchTrip,
  reopenTrip,
  searchPlaces,
  type Place,
  type Travel,
  type StopCreate,
  type StopMove,
  type StopPatch,
  type Trip,
  type TripPatch,
  type TripSummary,
} from "./api";

const TRIPS_KEY = ["viajes"] as const;
const tripKey = (tripId: string) => ["viajes", tripId] as const;

/** Clave de la lista de viajes en la caché (otras features la invalidan). */
export const tripsQueryKey = TRIPS_KEY;
/** Clave de un viaje en la caché (otras features la invalidan o la observan). */
export const tripQueryKey = tripKey;

/** Fallo de una consulta: lleva el estado HTTP (0 si no hubo respuesta) para elegir el aviso. */
export class ApiFailure extends Error {
  readonly status: number;
  readonly code: string | undefined;
  /** Los `details` del error de la API, si los trae (p. ej. los `mediaIds` que faltan). */
  readonly details: Record<string, unknown> | undefined;
  constructor(failure: {
    status: number;
    code?: string | undefined;
    details?: Record<string, unknown> | undefined;
  }) {
    super(`api: ${String(failure.status)}`);
    this.status = failure.status;
    this.code = failure.code;
    this.details = failure.details;
  }
}

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/** Deja el viaje devuelto en la caché: su ficha y, si está cargada, la lista. */
function storeTrip(queryClient: QueryClient, trip: Trip) {
  queryClient.setQueryData(tripKey(trip.id), trip);
  queryClient.setQueryData<TripSummary[]>(TRIPS_KEY, (list) => {
    if (list === undefined) return list;
    return list.some((t) => t.id === trip.id)
      ? list.map((t) => (t.id === trip.id ? trip : t))
      : [...list, trip];
  });
}

const tripsQueryFn = async (): Promise<TripSummary[]> => unwrap(await listTrips()).trips;
const tripQueryFn = (tripId: string) => async (): Promise<Trip> => unwrap(await getTrip(tripId));

/** Viajes de la persona (incluye los archivados; la pantalla los separa). */
export function useTrips() {
  const { status } = useSession();
  return useQuery({ queryKey: TRIPS_KEY, enabled: status === "signedIn", queryFn: tripsQueryFn });
}

export function useTrip(tripId: string | null) {
  const { status } = useSession();
  return useQuery({
    queryKey: tripKey(tripId ?? ""),
    // Sin viaje (`null`) no se pide nada.
    enabled: status === "signedIn" && tripId !== null,
    queryFn: tripQueryFn(tripId ?? ""),
  });
}

/** Sin conexión: pide la lista de viajes y la deja en la caché. Lanza si no llega. */
export async function fetchTripsForOffline(queryClient: QueryClient): Promise<TripSummary[]> {
  return await queryClient.query({ queryKey: TRIPS_KEY, queryFn: tripsQueryFn, staleTime: 0 });
}

/** Sin conexión: el viaje con sus días y paradas. */
export const prefetchTripForOffline: OfflineTripPrefetch = async (queryClient, tripId) =>
  await queryClient.query({
    queryKey: tripKey(tripId),
    queryFn: tripQueryFn(tripId),
    staleTime: 0,
  });

/** Ejecuta una llamada que devuelve el `Trip` y, si va bien, lo guarda en la caché. */
function useTripMutation<Args extends unknown[]>(
  call: (...args: Args) => Promise<ApiResult<Trip>>,
) {
  const queryClient = useQueryClient();
  return useCallback(
    async (...args: Args) => {
      const result = await call(...args);
      if (result.ok) storeTrip(queryClient, result.data);
      return result;
    },
    [queryClient, call],
  );
}

/** `POST /v1/viajes`; el `id` lo pone quien llama, así repetir el envío no duplica el viaje. */
export const useCreateTrip = () => useTripMutation(createTrip);

export function useUpdateTrip(tripId: string) {
  const call = useCallback(async (patch: TripPatch) => await patchTrip(tripId, patch), [tripId]);
  return useTripMutation(call);
}

export function useArchiveTrip(tripId: string) {
  const call = useCallback(async () => await archiveTrip(tripId), [tripId]);
  return useTripMutation(call);
}

export function useReopenTrip(tripId: string) {
  const call = useCallback(async () => await reopenTrip(tripId), [tripId]);
  return useTripMutation(call);
}

/** Añade una parada; el `id` de `body` lo pone quien llama, así repetir el envío no la duplica. */
export function useAddStop(tripId: string) {
  const call = useCallback(async (body: StopCreate) => await addStop(tripId, body), [tripId]);
  return useTripMutation(call);
}

export function useUpdateStop(tripId: string) {
  const call = useCallback(
    async (stopId: string, patch: StopPatch) => await patchStop(tripId, stopId, patch),
    [tripId],
  );
  return useTripMutation(call);
}

export function useDeleteStop(tripId: string) {
  const call = useCallback(async (stopId: string) => await deleteStop(tripId, stopId), [tripId]);
  return useTripMutation(call);
}

/** `index` es el índice FINAL en el día de destino; el servidor decide si la parada conserva su hora. */
export function useMoveStop(tripId: string) {
  const call = useCallback(
    async (stopId: string, move: StopMove) => await moveStop(tripId, stopId, move),
    [tripId],
  );
  return useTripMutation(call);
}

/** `DELETE`; si va bien, el viaje desaparece de la caché y de la lista. */
export function useDeleteTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const result = await deleteTrip(tripId);
    if (result.ok) {
      queryClient.setQueryData<TripSummary[]>(TRIPS_KEY, (list) =>
        list?.filter((t) => t.id !== tripId),
      );
      queryClient.removeQueries({ queryKey: tripKey(tripId), exact: true });
    }
    return result;
  }, [queryClient, tripId]);
}

/** Mínimo de caracteres para buscar un sitio. */
export const SEARCH_MIN_CHARS = 3;

/**
 * Búsqueda de sitios del término ya enviado (al pulsar «Buscar» o Intro): nunca mientras se
 * escribe, porque la política de Nominatim no admite autocompletado. Un término vacío o de menos
 * de 3 caracteres no busca. Lo buscado y `near` no se guardan ni se registran; la caché vive solo
 * en memoria.
 */
export function useSearchPlaces(submitted: string, near?: { lat: number; lng: number }) {
  const { status } = useSession();
  const term = submitted.trim();
  return useQuery({
    queryKey: ["lugares", "buscar", term, near?.lat, near?.lng],
    enabled: status === "signedIn" && term.length >= SEARCH_MIN_CHARS,
    staleTime: 60_000,
    queryFn: async (): Promise<Place[]> => unwrap(await searchPlaces(term, near)).places,
  });
}

/**
 * Traslado a pie de `from` a `to`; sin consulta mientras falte alguno. `from` puede ser la ubicación
 * del teléfono: ya llega redondeada, la clave vive solo en memoria y se descarta al minuto.
 */
export function useTravel(
  from: { lat: number; lng: number } | null,
  to: { lat: number; lng: number } | null,
) {
  const { status } = useSession();
  return useQuery({
    queryKey: ["lugares", "traslado", from?.lat, from?.lng, to?.lat, to?.lng],
    enabled: status === "signedIn" && from !== null && to !== null,
    staleTime: 60_000,
    gcTime: 60_000,
    retry: false,
    queryFn: async (): Promise<Travel> => {
      if (from === null || to === null) throw new ApiFailure({ status: 400 });
      return unwrap(await getTravel(from, to));
    },
  });
}

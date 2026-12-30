import { type StopMedia, useStopMedia } from "../../medios";
import { ApiFailure, type Trip, useTrip } from "../../viajes";
import { useMyPlans } from "./hooks";

export type PlanTrip = {
  /** El viaje del plan; `null` si no tiene, ya no existe o aún no se sabe. */
  trip: Trip | null;
  /** Sus fotos y vídeos por parada. */
  stops: StopMedia[];
  state: "loading" | "failed" | "ready";
  retry: () => void;
};

/** El viaje ya no existe o ya no se puede leer: no es un fallo que se arregle reintentando. */
const gone = (error: unknown) =>
  error instanceof ApiFailure && (error.status === 404 || error.status === 403);

/**
 * El viaje del que sale un plan y sus fotos por parada. Hasta que no está `ready` no se sabe qué
 * falta por subir ni cuál de lo elegido es un vídeo.
 */
export function usePlanTrip(planId: string): PlanTrip {
  const plans = useMyPlans();
  const tripId = plans.data?.find((plan) => plan.id === planId)?.sourceTripId ?? null;
  const trip = useTrip(tripId);
  const media = useStopMedia(tripId);
  const lost = gone(trip.error) || gone(media.error);
  const queries = [plans, ...(tripId === null || lost ? [] : [trip, media])];
  const state = queries.every((query) => query.data !== undefined)
    ? "ready"
    : queries.some((query) => query.data === undefined && query.isError && !query.isFetching)
      ? "failed"
      : "loading";
  return {
    trip: lost ? null : (trip.data ?? null),
    stops: media.data ?? [],
    state,
    retry: () => {
      for (const query of queries) if (query.data === undefined) void query.refetch();
    },
  };
}

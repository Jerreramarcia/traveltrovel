import { addDays, nowInZone } from "@app/shared";
import type { QueryClient } from "@tanstack/react-query";

// Descarga por adelantado de los viajes que se van a necesitar sin red. Cada feature aporta lo
// suyo (la raíz de la app lo compone en `OfflineSources`): esta feature no conoce ninguna.

/** Días por delante en los que un viaje que aún no empieza ya se guarda. */
export const PREFETCH_DAYS_AHEAD = 30;

export type OfflineTrip = {
  id: string;
  archived: boolean;
  startDate: string;
  endDate: string;
  timeZone: string;
};

export type OfflineContext = {
  profileId: string;
  wifi: boolean;
  /** Falso si entretanto cambió la cuenta o se cortó la red: lo largo se deja de bajar. */
  isActive: () => boolean;
};

/** Baja a la caché (y a los ficheros) una parte de un viaje. Puede lanzar: se ignora. */
export type OfflineTripPrefetch = (
  queryClient: QueryClient,
  tripId: string,
  context: OfflineContext,
) => Promise<unknown>;

/** Baja a la caché (y a los ficheros) algo de la cuenta que no es de un viaje. Puede lanzar: se ignora. */
export type OfflineAccountPrefetch = (
  queryClient: QueryClient,
  context: OfflineContext,
) => Promise<unknown>;

export type OfflineSources = {
  /** Pide la lista de viajes (y la deja en la caché). */
  trips: (queryClient: QueryClient) => Promise<OfflineTrip[]>;
  /** Lo que se baja de cada viaje: viaje y paradas, viajeros, reservas y ficheros, gastos, fotos. */
  perTrip: OfflineTripPrefetch[];
  /** Lo de la cuenta que se baja aunque no lleguen los viajes (los planes guardados). */
  account?: OfflineAccountPrefetch[];
};

function today(trip: OfflineTrip, now: Date): string {
  try {
    return nowInZone(trip.timeZone, now).date;
  } catch {
    return nowInZone("UTC", now).date;
  }
}

/** No archivado, no ha acabado y empieza en 30 días o menos (en la zona del viaje). */
export function isOfflineTrip(trip: OfflineTrip, now: Date = new Date()): boolean {
  const date = today(trip, now);
  return (
    !trip.archived && trip.endDate >= date && trip.startDate <= addDays(date, PREFETCH_DAYS_AHEAD)
  );
}

/**
 * Baja la lista de viajes y, de los que cumplen `isOfflineTrip`, todo lo de `sources.perTrip`; después,
 * lo de la cuenta (`sources.account`), que no debe retrasar lo del próximo viaje.
 * Las miniaturas solo con `wifi` (lo decide cada fuente con el contexto). Nunca lanza.
 */
export async function prefetchOfflineTrips(
  queryClient: QueryClient,
  {
    wifi,
    profileId,
    sources,
    now = new Date(),
    isActive = () => true,
  }: {
    wifi: boolean;
    profileId: string;
    sources: OfflineSources;
    now?: Date;
    /** Falso si entretanto cambió la cuenta o se cortó la red: se deja de bajar. */
    isActive?: () => boolean;
  },
): Promise<void> {
  const context = { profileId, wifi, isActive };
  await prefetchTrips(queryClient, sources, context, now);
  if (sources.account !== undefined && isActive()) {
    await Promise.allSettled(
      sources.account.map(async (prefetch) => await prefetch(queryClient, context)),
    );
  }
}

async function prefetchTrips(
  queryClient: QueryClient,
  sources: OfflineSources,
  context: OfflineContext,
  now: Date,
): Promise<void> {
  let trips: OfflineTrip[];
  try {
    trips = await sources.trips(queryClient);
  } catch {
    return;
  }
  for (const trip of trips.filter((candidate) => isOfflineTrip(candidate, now))) {
    if (!context.isActive()) return;
    await Promise.allSettled(
      sources.perTrip.map(async (prefetch) => await prefetch(queryClient, trip.id, context)),
    );
  }
}

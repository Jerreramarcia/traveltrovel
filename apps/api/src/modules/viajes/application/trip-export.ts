import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { TripMembership } from "./trip-membership.js";
import type { TripRepository } from "./trip-repository.js";

/**
 * Registra la sección `viajes` de la descarga de datos: los viajes donde la persona es miembro
 * activo, con sus paradas.
 */
export function registerTripExport(
  registry: DataExportRegistry,
  deps: { repo: TripRepository; membership: TripMembership },
) {
  registry.register("viajes", async ({ profileId }) => {
    const trips = await deps.repo.listByIds(await deps.membership.tripIdsOf(profileId));
    return {
      trips: await Promise.all(
        trips.map(async (trip) => ({ ...trip, stops: await deps.repo.getStops(trip.id) })),
      ),
    };
  });
}

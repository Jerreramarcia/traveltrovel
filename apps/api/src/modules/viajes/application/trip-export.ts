import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { TripRepository } from "./trip-repository.js";

/** Registra la sección `viajes` de la descarga de datos: los viajes de la persona con sus paradas. */
export function registerTripExport(registry: DataExportRegistry, deps: { repo: TripRepository }) {
  registry.register("viajes", async ({ profileId }) => {
    const trips = await deps.repo.listByOwner(profileId);
    return {
      trips: await Promise.all(
        trips.map(async (trip) => ({ ...trip, stops: await deps.repo.getStops(trip.id) })),
      ),
    };
  });
}

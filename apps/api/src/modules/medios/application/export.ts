import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { PhotoRepository } from "./photo-repository.js";

/**
 * Registra la sección `medios` de la descarga de datos: las fotos que subió la persona, en todos
 * sus viajes, sin imágenes ni claves de almacenamiento.
 */
export function registerPhotoExport(
  registry: DataExportRegistry,
  deps: { repo: Pick<PhotoRepository, "listUploadedBy"> },
): void {
  registry.register("medios", async ({ profileId }) => ({
    photos: (await deps.repo.listUploadedBy(profileId)).map((p) => ({
      id: p.id,
      tripId: p.tripId,
      dayNumber: p.dayNumber,
      stopId: p.stopId,
      takenAt: p.takenAt,
      width: p.width,
      height: p.height,
      size: p.size,
      createdAt: p.createdAt.toISOString(),
    })),
  }));
}

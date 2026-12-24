import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { PhotoRepository } from "./photo-repository.js";
import type { VideoRepository } from "./video-repository.js";

/**
 * Registra la sección `medios` de la descarga de datos: las fotos y vídeos que subió la persona, en todos
 * sus viajes, sin imágenes ni claves de almacenamiento.
 */
export function registerPhotoExport(
  registry: DataExportRegistry,
  deps: {
    repo: Pick<PhotoRepository, "listUploadedBy">;
    videos: Pick<VideoRepository, "listUploadedBy">;
  },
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
    videos: (await deps.videos.listUploadedBy(profileId)).map((v) => ({
      id: v.id,
      tripId: v.tripId,
      memoryId: v.memoryId,
      dayNumber: v.dayNumber,
      stopId: v.stopId,
      takenAt: v.takenAt,
      durationSeconds: v.durationSeconds,
      width: v.width,
      height: v.height,
      size: v.size,
      createdAt: v.createdAt.toISOString(),
    })),
  }));
}

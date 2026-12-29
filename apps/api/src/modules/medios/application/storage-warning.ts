import type { ErrorReporter } from "../../../platform/observability.js";
import { STORAGE_WARN_BYTES } from "../domain/video.js";
import type { PhotoRepository } from "./photo-repository.js";
import type { PlanMediaRepository } from "./plan-media-repository.js";
import type { VideoRepository } from "./video-repository.js";

/**
 * Aviso (registros y Sentry) si lo guardado en `medios` pasa de `STORAGE_WARN_BYTES`: suma de los
 * tamaños de las tablas (fotos, vídeos listos y medios de planes), sin listar R2. Una vez por
 * subida; nunca rompe la subida.
 */
export async function warnIfStorageHigh(deps: {
  repo: Pick<PhotoRepository, "totalBytes">;
  videos: Pick<VideoRepository, "totalBytes">;
  planMedia: Pick<PlanMediaRepository, "totalBytes">;
  errorReporter: ErrorReporter;
}): Promise<void> {
  try {
    const total =
      (await deps.repo.totalBytes()) +
      (await deps.videos.totalBytes()) +
      (await deps.planMedia.totalBytes());
    if (total > STORAGE_WARN_BYTES) {
      deps.errorReporter.capture(
        new Error(
          `medios: ${String(total)} bytes guardados, por encima de ${String(STORAGE_WARN_BYTES)}`,
        ),
        { totalBytes: total, limit: STORAGE_WARN_BYTES },
      );
    }
  } catch {
    // El aviso es un extra: la subida ya está hecha.
  }
}

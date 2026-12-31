import type { DomainEvent } from "@app/shared";
import type { FileStorage } from "../../../platform/file-storage.js";
import { tripPhotosPrefix } from "../domain/photo.js";
import { tripVideosPrefix } from "../domain/video.js";
import { removeMemoryWithMedia } from "./memory-use-cases.js";
import type { MemoryRepository } from "./memory-repository.js";
import type { PhotoRepository } from "./photo-repository.js";
import type { VideoRepository } from "./video-repository.js";

/** Borrado de las fotos y vídeos de un viaje (lo usa también el borrado de cuenta en `app.ts`). */
export interface MediosCleanup {
  deleteTripData(tripId: string): Promise<void>;
}

/** Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca. */
export function createMediosCleanup(deps: {
  repo: PhotoRepository;
  videos: VideoRepository;
  memories: MemoryRepository;
  storage: FileStorage;
}): MediosCleanup {
  return {
    async deleteTripData(tripId) {
      await deps.repo.deleteTripData(tripId);
      await deps.videos.deleteTripData(tripId);
      await deps.memories.deleteTripData(tripId);
      await deps.storage.deletePrefix(tripPhotosPrefix(tripId));
      await deps.storage.deletePrefix(tripVideosPrefix(tripId));
    },
  };
}

/**
 * Los ids de las fotos y los vídeos que subió una cuenta. `planes` lo pregunta al borrar la cuenta,
 * antes de que `handleAccountDeleted` olvide quién los subió (lo garantiza el orden en `app.ts`).
 */
export function createUploadedMedia(deps: {
  repo: Pick<PhotoRepository, "listUploadedBy">;
  videos: Pick<VideoRepository, "listUploadedBy">;
}): { idsOf(profileId: string): Promise<string[]> } {
  return {
    async idsOf(profileId) {
      const photos = await deps.repo.listUploadedBy(profileId);
      const videos = await deps.videos.listUploadedBy(profileId);
      return [...photos.map((p) => p.id), ...videos.map((v) => v.id)];
    },
  };
}

/** Lo que `medios` necesita de `viajes.TripDeleted` (`medios` no importa `viajes`). */
export type TripDeletedEvent = DomainEvent & { type: "viajes.TripDeleted"; tripId: string };

/** Lo que `medios` necesita de `identidad.AccountDeleted` (`medios` no importa `identidad`). */
export type AccountDeletedEvent = DomainEvent & {
  type: "identidad.AccountDeleted";
  profileId: string;
};

/**
 * Las fotos y vídeos son recuerdos del grupo: borrar la cuenta las deja en el álbum sin autor («Foto de
 * alguien que ya no está»).
 */
export async function handleAccountDeleted(
  deps: {
    repo: PhotoRepository;
    videos: VideoRepository;
    memories: MemoryRepository;
    storage: FileStorage;
  },
  event: Pick<AccountDeletedEvent, "profileId">,
): Promise<void> {
  // Los recuerdos private no son del grupo: se van con sus fotos y vídeos (filas y luego ficheros).
  // Uno que falla no frena a los demás ni deja la cuenta sin olvidar: el fallo sale al final.
  let failure: { error: unknown } | null = null;
  try {
    for (const memory of await deps.memories.listByAuthor(event.profileId)) {
      if (memory.visibility !== "private") continue;
      try {
        await removeMemoryWithMedia(deps, memory);
      } catch (error) {
        failure ??= { error };
      }
    }
  } finally {
    await deps.repo.forgetProfile(event.profileId);
    await deps.videos.forgetProfile(event.profileId);
    await deps.memories.forgetProfile(event.profileId);
  }
  if (failure) throw failure.error;
}

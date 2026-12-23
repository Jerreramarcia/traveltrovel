import type { DomainEvent } from "@app/shared";
import type { FileStorage } from "../../../platform/file-storage.js";
import { tripPhotosPrefix } from "../domain/photo.js";
import type { PhotoRepository } from "./photo-repository.js";

/** Borrado de las fotos de un viaje (lo usa también el borrado de cuenta en `app.ts`). */
export interface MediosCleanup {
  deleteTripData(tripId: string): Promise<void>;
}

/** Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca. */
export function createMediosCleanup(deps: {
  repo: PhotoRepository;
  storage: FileStorage;
}): MediosCleanup {
  return {
    async deleteTripData(tripId) {
      await deps.repo.deleteTripData(tripId);
      await deps.storage.deletePrefix(tripPhotosPrefix(tripId));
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
 * Las fotos son recuerdos del grupo: borrar la cuenta las deja en el álbum sin autor («Foto de
 * alguien que ya no está»).
 */
export async function handleAccountDeleted(
  deps: { repo: Pick<PhotoRepository, "forgetProfile"> },
  event: Pick<AccountDeletedEvent, "profileId">,
): Promise<void> {
  await deps.repo.forgetProfile(event.profileId);
}

import type { ImagePickerAsset } from "expo-image-picker";
import type { Trip } from "../viajes";
import { discardBlurFile } from "./blur";
import { type Coords, coordsFromExif, takenAtFromExif } from "./exif";
import { placePhoto } from "./placePhoto";
import { preparePhoto } from "./preparePhoto";
import { enqueueUploads, type NewUpload } from "./queue/uploadQueue";

/** Una foto elegida en la galería, con lo que la app lee de su EXIF. Solo vive en memoria. */
export type PickedPhoto = {
  asset: ImagePickerAsset;
  takenAt: string | null;
  coords: Coords | null;
};

export const pickedPhoto = (asset: ImagePickerAsset): PickedPhoto => ({
  asset,
  takenAt: takenAtFromExif(asset.exif),
  coords: coordsFromExif(asset.exif),
});

/** Paradas del viaje con su día y su posición, para colocar en el móvil. */
const stopsOf = (trip: Trip) =>
  trip.days.flatMap((day) =>
    day.stops.map((stop) => ({
      id: stop.id,
      dayNumber: day.dayNumber,
      lat: stop.place.lat,
      lng: stop.place.lng,
    })),
  );

/** El recuerdo al que va una foto, con el día y la parada que eligió su autor. */
export type MemoryPlacement = { memoryId: string; dayNumber: number; stopId: string | null };

/** El día y la parada que le tocan a una foto por su fecha y su ubicación. */
export const placePicked = (trip: Trip, photo: Pick<PickedPhoto, "takenAt" | "coords">) =>
  placePhoto(photo, trip, stopsOf(trip));

/** Una subida lista para la cola y los ficheros temporales que se borran al encolarla. */
export type PreparedUpload = { upload: NewUpload; temporary: string[] };

/** Por qué no se pudo preparar una foto: no se encola nada. */
export type PrepareFailure = {
  ok: false;
  status: 413 | 422;
  code: "FILE_TOO_LARGE" | "PHOTO_UNREADABLE";
};

/**
 * Coloca la foto con su fecha y su ubicación y la recodifica sin metadatos: devuelve su subida
 * para la cola, con su `id` del cliente. Las coordenadas se usan solo para colocar: no van en la
 * cola ni en la subida. Si no se pudo recodificar, no hay subida (413 `FILE_TOO_LARGE` si pesaba
 * demasiado).
 */
export async function preparePickedPhoto(
  trip: Trip,
  photo: PickedPhoto,
  id: string,
  memory?: MemoryPlacement,
): Promise<{ ok: true; prepared: PreparedUpload } | PrepareFailure> {
  const placement = memory ?? placePicked(trip, photo);
  let prepared;
  try {
    prepared = await preparePhoto(photo.asset);
  } catch (error) {
    return error instanceof Error && error.message === "PHOTO_TOO_LARGE"
      ? { ok: false, status: 413, code: "FILE_TOO_LARGE" }
      : { ok: false, status: 422, code: "PHOTO_UNREADABLE" };
  }
  return {
    ok: true,
    prepared: {
      upload: {
        target: {
          kind: "tripPhoto",
          tripId: trip.id,
          photoId: id,
          takenAt: photo.takenAt,
          dayNumber: placement.dayNumber,
          stopId: placement.stopId,
          memoryId: memory?.memoryId ?? null,
          width: prepared.image.width,
          height: prepared.image.height,
        },
        file: prepared.image.uri,
        thumb: prepared.thumb.uri,
      },
      temporary: [prepared.image.uri, prepared.thumb.uri],
    },
  };
}

/**
 * Encola lo preparado (detrás de `before`, p. ej. su recuerdo) en la cola de la cuenta: la cola se
 * queda su copia y los temporales se borran. Lanza si no se pudo encolar.
 */
export async function enqueuePrepared(
  profileId: string,
  prepared: PreparedUpload[],
  before: NewUpload[] = [],
): Promise<void> {
  try {
    await enqueueUploads(profileId, [...before, ...prepared.map((item) => item.upload)]);
  } finally {
    for (const uri of prepared.flatMap((item) => item.temporary)) discardBlurFile(uri);
  }
}

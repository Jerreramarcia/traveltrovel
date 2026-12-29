import type { ImagePickerAsset } from "expo-image-picker";
import type { ApiResult } from "../../lib/apiResult";
import type { Trip } from "../viajes";
import { type Photo, uploadPhoto } from "./api";
import { type Coords, coordsFromExif, takenAtFromExif } from "./exif";
import { placePhoto } from "./placePhoto";
import { preparePhoto } from "./preparePhoto";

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

/**
 * Coloca la foto con su fecha y su ubicación, la recodifica sin metadatos y la sube con su `id`
 * del cliente. Las coordenadas se usan solo para colocar: no van en la subida. Si no se pudo
 * recodificar, no se sube nada (413 `FILE_TOO_LARGE` si pesaba demasiado).
 */
export async function uploadPickedPhoto(
  trip: Trip,
  photo: PickedPhoto,
  id: string,
  memory?: MemoryPlacement,
): Promise<ApiResult<Photo>> {
  const placement = memory ?? placePicked(trip, photo);
  let prepared;
  try {
    prepared = await preparePhoto(photo.asset);
  } catch (error) {
    return error instanceof Error && error.message === "PHOTO_TOO_LARGE"
      ? { ok: false, status: 413, code: "FILE_TOO_LARGE" }
      : { ok: false, status: 422, code: "PHOTO_UNREADABLE" };
  }
  return await uploadPhoto(trip.id, {
    id,
    takenAt: photo.takenAt,
    dayNumber: placement.dayNumber,
    stopId: placement.stopId,
    ...(memory === undefined ? {} : { memoryId: memory.memoryId }),
    width: prepared.image.width,
    height: prepared.image.height,
    image: prepared.image.uri,
    thumb: prepared.thumb.uri,
  });
}

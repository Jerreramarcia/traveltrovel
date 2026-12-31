import type { ImagePickerAsset } from "expo-image-picker";
import type { Trip } from "../viajes";
import { discardBlurFile } from "./blur";
import { type Coords, coordsFromExif, takenAtFromExif } from "./exif";
import { type PlacedBy, placePhoto } from "./placePhoto";
import { readVideo } from "./pickVideo";
import { preparePhoto } from "./preparePhoto";
import { enqueueUploads, type NewUpload } from "./queue/uploadQueue";
import { prepareVideoUpload } from "./stopMedia";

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
export type MemoryPlacement = {
  memoryId: string;
  dayNumber: number;
  stopId: string | null;
  placedBy?: PlacedBy;
};

/** Día y parada de un medio suelto; sin día, `null`. Sin `placedBy`, los eligió la persona. */
export type MediaPlacement = {
  dayNumber: number | null;
  stopId: string | null;
  placedBy?: PlacedBy;
};

/** El día y la parada que le tocan a una foto por su fecha y su ubicación. */
export const placePicked = (trip: Trip, photo: Pick<PickedPhoto, "takenAt" | "coords">) =>
  placePhoto(photo, trip, stopsOf(trip));

/**
 * El `placedBy` de una foto que va a un sitio que no es el suyo por fuerza (el de su recuerdo):
 * el de su propia propuesta si coincide con él; si no, `manual`.
 */
export function placedByAt(
  trip: Trip,
  photo: Pick<PickedPhoto, "takenAt" | "coords">,
  place: { dayNumber: number | null; stopId: string | null },
): PlacedBy {
  const own = placePicked(trip, photo);
  return own.dayNumber === place.dayNumber && own.stopId === place.stopId ? own.placedBy : "manual";
}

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
  chosen?: MemoryPlacement | MediaPlacement,
): Promise<{ ok: true; prepared: PreparedUpload } | PrepareFailure> {
  const placement = chosen ?? placePicked(trip, photo);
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
          placedBy: placement.placedBy ?? "manual",
          memoryId: chosen !== undefined && "memoryId" in chosen ? chosen.memoryId : null,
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

/** Algo elegido para añadir: su id de subida y dónde va. */
export type ChosenMedia = { id: string; asset: ImagePickerAsset; place: MediaPlacement };

/** Por qué algo elegido no se pudo preparar. */
export type MediaReason =
  "tooLarge" | "unreadable" | "tooLong" | "videoTooLarge" | "videoUnreadable";

async function prepareVideo(trip: Trip, item: ChosenMedia): Promise<PreparedUpload | MediaReason> {
  try {
    const video = await readVideo(item.asset);
    if ("error" in video) return video.error === "tooLong" ? "tooLong" : "videoTooLarge";
    const result = await prepareVideoUpload(trip.id, video, item.id, item.place);
    return result.ok ? result.prepared : "videoUnreadable";
  } catch {
    return "videoUnreadable";
  }
}

/**
 * Prepara fotos y vídeos y los deja en la cola de la cuenta. Devuelve lo que no se pudo preparar,
 * con su motivo, por id; lo demás queda encolado. Lanza si no se pudo encolar. Si `cancelled` se
 * cumple antes de encolar, no se encola nada.
 */
export async function addMedia(
  trip: Trip,
  profileId: string,
  items: ChosenMedia[],
  {
    onProgress,
    cancelled = () => false,
    planId,
  }: {
    onProgress?: (done: number) => void;
    cancelled?: () => boolean;
    /** Se añade al publicar ese plan. */
    planId?: string;
  } = {},
): Promise<Map<string, MediaReason>> {
  const prepared: PreparedUpload[] = [];
  const failed = new Map<string, MediaReason>();
  for (const [index, item] of items.entries()) {
    if (cancelled()) break;
    onProgress?.(index + 1);
    if (item.asset.type === "video") {
      const result = await prepareVideo(trip, item);
      if (typeof result === "string") failed.set(item.id, result);
      else prepared.push(result);
    } else {
      const result = await preparePickedPhoto(trip, pickedPhoto(item.asset), item.id, item.place);
      if (result.ok) prepared.push(result.prepared);
      else failed.set(item.id, result.code === "FILE_TOO_LARGE" ? "tooLarge" : "unreadable");
    }
  }
  if (cancelled()) {
    for (const uri of prepared.flatMap((item) => item.temporary)) discardBlurFile(uri);
    return failed;
  }
  if (planId !== undefined) {
    for (const { upload } of prepared) {
      const { target } = upload;
      if (target.kind === "tripPhoto" || target.kind === "tripVideo") target.planId = planId;
    }
  }
  await enqueuePrepared(profileId, prepared);
  return failed;
}

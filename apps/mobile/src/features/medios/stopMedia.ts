import type { paths } from "@app/contracts/client";
import { useQuery } from "@tanstack/react-query";
import * as VideoThumbnails from "expo-video-thumbnails";
import { apiBaseUrl, getApiClient } from "../../lib/api";
import { type ApiResult, guarded } from "../../lib/apiResult";
import { putFile } from "../../lib/uploadFile";
import { useSession } from "../identidad";
import { ApiFailure, uuidv7 } from "../viajes";
import { createVideoRecord, type Photo, THUMB_MAX_BYTES, uploadPhoto, videoFilePath } from "./api";
import { discardBlurFile } from "./blur";
import { takenAtFromExif } from "./exif";
import type { PickedVideo } from "./pickVideo";
import { encode, preparePhoto } from "./preparePhoto";
import type { ImagePickerAsset } from "expo-image-picker";
import type { NewUpload } from "./queue/uploadQueue";
import { photosKey } from "./usePhotos";

// Las fotos y vídeos del viaje por parada (el álbum de una parada al publicar) y lo que se añade
// desde la galería directamente a una parada.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const BY_STOP = "/v1/viajes/{tripId}/medios-por-parada";
/** Lado mayor de la portada de un vídeo. */
const POSTER_SIDE = 720;

// Plazo de subida de un vídeo: un margen fijo más lo que tarda a 256 kB/s, la red más lenta que
// se espera (50 MB: algo más de cuatro minutos).
const VIDEO_UPLOAD_BASE_MS = 60_000;
const VIDEO_UPLOAD_MS_PER_MB = 4_000;
export const videoUploadTimeoutMs = (bytes: number) =>
  VIDEO_UPLOAD_BASE_MS + Math.ceil(bytes / (1024 * 1024)) * VIDEO_UPLOAD_MS_PER_MB;

export type StopMedia = Json<paths[typeof BY_STOP]["get"]["responses"][200]>["stops"][number];
export type TripVideo = StopMedia["videos"][number];

/** Dónde se coloca lo que se sube a una parada. */
export type StopPlacement = { dayNumber: number; stopId: string };
/** Lo mismo para un vídeo, que en el diario puede ir sin parada y a un recuerdo. */
export type VideoPlacement = { dayNumber: number; stopId: string | null; memoryId?: string };

// Bajo la clave del álbum: lo que invalide las fotos del viaje invalida también esto.
const stopMediaKey = (tripId: string) => [...photosKey(tripId), "por-parada"] as const;

export function useStopMedia(tripId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: stopMediaKey(tripId),
    enabled: status === "signedIn",
    queryFn: async () => {
      const result = await guarded(
        async () => await getApiClient().GET(BY_STOP, { params: { path: { tripId } } }),
      );
      if (!result.ok) throw new ApiFailure(result);
      return result.data.stops;
    },
  });
}

export const videoUri = (tripId: string, videoId: string) =>
  `${apiBaseUrl()}/v1/viajes/${encodeURIComponent(tripId)}/videos/${encodeURIComponent(videoId)}/video`;

export const videoPosterUri = (tripId: string, videoId: string) =>
  `${apiBaseUrl()}/v1/viajes/${encodeURIComponent(tripId)}/videos/${encodeURIComponent(videoId)}/portada`;

const unreadable = { ok: false, status: 422, code: "PHOTO_UNREADABLE" } as const;

/** Sube una foto de la galería al álbum del viaje, colocada en esa parada y sin metadatos. */
export async function uploadStopPhoto(
  tripId: string,
  asset: ImagePickerAsset,
  placement: StopPlacement,
): Promise<ApiResult<Photo>> {
  let prepared;
  try {
    prepared = await preparePhoto(asset);
  } catch {
    return unreadable;
  }
  const uploaded = await uploadPhoto(tripId, {
    id: uuidv7(),
    takenAt: takenAtFromExif(asset.exif),
    ...placement,
    width: prepared.image.width,
    height: prepared.image.height,
    image: prepared.image.uri,
    thumb: prepared.thumb.uri,
  });
  // Al reintentar se preparan de nuevo desde la galería: no se quedan en el móvil.
  discardBlurFile(prepared.image.uri);
  discardBlurFile(prepared.thumb.uri);
  return uploaded;
}

/** La portada de un vídeo: su primer fotograma, en JPEG sin metadatos y dentro del tope. */
export async function videoPoster(uri: string): Promise<string> {
  const frame = await VideoThumbnails.getThumbnailAsync(uri, { time: 0 });
  try {
    return (await encode(frame, POSTER_SIDE, THUMB_MAX_BYTES)).uri;
  } finally {
    discardBlurFile(frame.uri);
  }
}

// El id y la portada de cada vídeo elegido que aún no ha subido entero: al reintentar se manda lo
// mismo y el servidor sigue con el registro que ya tiene en vez de crear otro.
const pending = new WeakMap<PickedVideo, { id: string; poster: string }>();

/**
 * Sube un vídeo al álbum del viaje en dos pasos: sus datos con la portada y luego el fichero. El
 * servidor le quita la ubicación al guardarlo. Devuelve su id. Para reintentar, se pasa el mismo
 * `video`.
 */
export async function uploadStopVideo(
  tripId: string,
  video: PickedVideo,
  placement: VideoPlacement,
): Promise<ApiResult<{ id: string }>> {
  let kept = pending.get(video);
  if (kept === undefined) {
    try {
      kept = { id: uuidv7(), poster: await videoPoster(video.uri) };
    } catch {
      return unreadable;
    }
    pending.set(video, kept);
  }
  const { id, poster } = kept;
  const created = await createVideoRecord(tripId, {
    id,
    dayNumber: placement.dayNumber,
    stopId: placement.stopId,
    memoryId: placement.memoryId ?? null,
    durationSeconds: video.durationSeconds,
    width: video.width,
    height: video.height,
    poster,
  });
  if (!created.ok) return created;

  const stored = await putFile(
    videoFilePath(tripId, id),
    video.uri,
    video.uri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4",
    videoUploadTimeoutMs(video.size),
  );
  // `ID_CONFLICT`: el fichero ya llegó en un intento anterior.
  if (!stored.ok && stored.code !== "ID_CONFLICT") return stored;
  pending.delete(video);
  discardBlurFile(poster);
  return { ok: true, data: { id } };
}

/**
 * La subida de un vídeo para la cola, con su portada (un temporal que se borra al encolarla). El
 * vídeo se sube desde la copia de la cola, en dos pasos y con el mismo `id`.
 */
export async function prepareVideoUpload(
  tripId: string,
  video: PickedVideo,
  id: string,
  placement: { dayNumber: number | null; stopId: string | null; memoryId?: string },
): Promise<
  | { ok: true; prepared: { upload: NewUpload; temporary: string[] } }
  | { ok: false; status: 422; code: "PHOTO_UNREADABLE" }
> {
  let poster: string;
  try {
    poster = await videoPoster(video.uri);
  } catch {
    return unreadable;
  }
  return {
    ok: true,
    prepared: {
      upload: {
        target: {
          kind: "tripVideo",
          tripId,
          videoId: id,
          dayNumber: placement.dayNumber,
          stopId: placement.stopId,
          memoryId: placement.memoryId ?? null,
          durationSeconds: video.durationSeconds,
          width: video.width,
          height: video.height,
          posterUri: poster,
        },
        file: video.uri,
        thumb: null,
      },
      temporary: [poster],
    },
  };
}

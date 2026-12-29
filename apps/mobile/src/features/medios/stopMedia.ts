import type { paths } from "@app/contracts/client";
import { useQuery } from "@tanstack/react-query";
import { File } from "expo-file-system";
import * as VideoThumbnails from "expo-video-thumbnails";
import { apiBaseUrl, getApiClient, getUploadClient } from "../../lib/api";
import { type ApiResult, guarded } from "../../lib/apiResult";
import { localFilePart } from "../../lib/localFilePart";
import { useSession } from "../identidad";
import { ApiFailure, uuidv7 } from "../viajes";
import { type Photo, THUMB_MAX_BYTES, uploadPhoto } from "./api";
import { takenAtFromExif } from "./exif";
import type { PickedVideo } from "./pickVideo";
import { encode, preparePhoto } from "./preparePhoto";
import type { ImagePickerAsset } from "expo-image-picker";
import { photosKey } from "./usePhotos";

// Las fotos y vídeos del viaje por parada (el álbum de una parada al publicar) y lo que se añade
// desde la galería directamente a una parada.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const BY_STOP = "/v1/viajes/{tripId}/medios-por-parada";
const VIDEOS = "/v1/viajes/{tripId}/videos";
const VIDEO_FILE = "/v1/viajes/{tripId}/videos/{videoId}/video";
/** Lado mayor de la portada de un vídeo. */
const POSTER_SIDE = 720;

export type StopMedia = Json<paths[typeof BY_STOP]["get"]["responses"][200]>["stops"][number];
export type TripVideo = StopMedia["videos"][number];
type VideoUploadBody = NonNullable<
  paths[typeof VIDEOS]["post"]["requestBody"]
>["content"]["multipart/form-data"];

/** Dónde se coloca lo que se sube. */
export type StopPlacement = { dayNumber: number; stopId: string };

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
  return await uploadPhoto(tripId, {
    id: uuidv7(),
    takenAt: takenAtFromExif(asset.exif),
    ...placement,
    width: prepared.image.width,
    height: prepared.image.height,
    image: prepared.image.uri,
    thumb: prepared.thumb.uri,
  });
}

/** La portada de un vídeo: su primer fotograma, en JPEG sin metadatos y dentro del tope. */
async function posterOf(uri: string): Promise<string> {
  const frame = await VideoThumbnails.getThumbnailAsync(uri, { time: 0 });
  return (await encode(frame, POSTER_SIDE, THUMB_MAX_BYTES)).uri;
}

/**
 * Sube un vídeo al álbum del viaje en dos pasos: sus datos con la portada y luego el fichero. El
 * servidor le quita la ubicación al guardarlo. Devuelve su id.
 */
export async function uploadStopVideo(
  tripId: string,
  video: PickedVideo,
  placement: StopPlacement,
): Promise<ApiResult<{ id: string }>> {
  const id = uuidv7();
  let poster;
  try {
    poster = await posterOf(video.uri);
  } catch {
    return unreadable;
  }
  const form = new FormData();
  form.append("id", id);
  form.append("dayNumber", String(placement.dayNumber));
  form.append("stopId", placement.stopId);
  form.append("durationSeconds", String(video.durationSeconds));
  form.append("width", String(video.width));
  form.append("height", String(video.height));
  form.append(
    "poster",
    localFilePart({ uri: poster, name: `${id}-poster.jpg`, type: "image/jpeg" }),
  );
  const created = await guarded(
    async () =>
      await getUploadClient().POST(VIDEOS, {
        params: { path: { tripId } },
        body: form as unknown as VideoUploadBody,
      }),
  );
  if (!created.ok) return created;

  let bytes: Uint8Array;
  try {
    bytes = await new File(video.uri).bytes();
  } catch {
    return unreadable;
  }
  const type = video.uri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4";
  const stored = await guarded(
    async () =>
      await getUploadClient().PUT(VIDEO_FILE, {
        params: { path: { tripId, videoId: id } },
        // El cuerpo es el fichero tal cual: el tipo generado lo describe como texto binario.
        body: bytes as unknown as string,
        bodySerializer: (body) => body,
        headers: { "Content-Type": type },
      }),
  );
  return stored.ok ? { ok: true, data: { id } } : stored;
}

import type { paths } from "@app/contracts/client";
import { apiBaseUrl, getApiClient, getUploadClient } from "../../lib/api";
import { acceptIfAlreadyDone, guarded } from "../../lib/apiResult";
import { localFilePart } from "../../lib/localFilePart";
import type { PlacedBy } from "./placePhoto";

// Llamadas del álbum de fotos de un viaje. Ninguna lanza: devuelven `ApiResult`. Nunca se registra
// lo que viaja. Los tipos salen del cliente generado.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;
type Body<T> = NonNullable<T> extends { content: { "application/json": infer B } } ? B : never;

const LIST = "/v1/viajes/{tripId}/fotos";
const ONE = "/v1/viajes/{tripId}/fotos/{photoId}";

/** Topes de la API: foto grande hasta 1 MB y miniatura hasta 100 KB. */
export const PHOTO_MAX_BYTES = 1_048_576;
export const THUMB_MAX_BYTES = 102_400;
/** Topes de un vídeo: 50 MB y 30 s (los de `@app/contracts`). */
export const VIDEO_MAX_BYTES = 52_428_800;
export const VIDEO_MAX_SECONDS = 30;
/** Fotos por página: el máximo que admite la API (un viaje tiene como mucho 1.000). */
const PAGE_LIMIT = 200;

export type PhotoList = Json<paths[typeof LIST]["get"]["responses"][200]>;
export type Photo = PhotoList["photos"][number];
/** Dónde se coloca una foto (`PATCH`). */
export type PhotoPlacement = Body<paths[typeof ONE]["patch"]["requestBody"]>;

/**
 * Lo que se sube de una foto: solo estos campos y las dos imágenes recodificadas (ficheros
 * locales). Nunca coordenadas ni el fichero original.
 */
export type PhotoUploadInput = PhotoPlacement & {
  id: string;
  takenAt: string | null;
  width: number;
  height: number;
  image: string;
  thumb: string;
  /** Recuerdo del diario al que pertenece. */
  memoryId?: string;
  /** Cómo se colocó (spec 6b §2.4.3). Las coordenadas nunca se mandan. */
  placedBy?: PlacedBy;
};
type PhotoUploadBody = NonNullable<
  paths[typeof LIST]["post"]["requestBody"]
>["content"]["multipart/form-data"];

const photoParams = (tripId: string, photoId: string) => ({
  params: { path: { tripId, photoId } },
});

/** Una página del álbum (por `takenAt`, las que no tienen fecha al final). */
export const listPhotos = async (tripId: string, cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET(LIST, {
        params: {
          path: { tripId },
          query: { limit: PAGE_LIMIT, ...(cursor === null ? {} : { cursor }) },
        },
      }),
  );

/** El formulario de la subida. Los campos nulos no se mandan. */
export function photoForm(upload: PhotoUploadInput): FormData {
  const form = new FormData();
  form.append("id", upload.id);
  if (upload.takenAt !== null) form.append("takenAt", upload.takenAt);
  if (upload.dayNumber !== null) form.append("dayNumber", String(upload.dayNumber));
  if (upload.stopId !== null) form.append("stopId", upload.stopId);
  if (upload.memoryId !== undefined) form.append("memoryId", upload.memoryId);
  if (upload.placedBy !== undefined) form.append("placedBy", upload.placedBy);
  form.append("width", String(upload.width));
  form.append("height", String(upload.height));
  // Cada fichero se lee del disco al enviar (`localFilePart`, lo que entiende el `fetch` de Expo).
  form.append(
    "image",
    localFilePart({ uri: upload.image, name: `${upload.id}.jpg`, type: "image/jpeg" }),
  );
  form.append(
    "thumb",
    localFilePart({ uri: upload.thumb, name: `${upload.id}-thumb.jpg`, type: "image/jpeg" }),
  );
  return form;
}

/**
 * Sube una foto (`multipart/form-data`) con su `id` del cliente: repetirla no la duplica.
 * 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 422 `TOO_MANY_PHOTOS` o `PHOTO_HAS_METADATA`.
 */
export const uploadPhoto = async (tripId: string, upload: PhotoUploadInput) => {
  const uploaded = await guarded(
    async () =>
      // El cliente manda el `FormData` tal cual: el tipo generado describe sus campos. Por el
      // cliente de subidas, con su propio plazo.
      await getUploadClient().POST(LIST, {
        params: { path: { tripId } },
        body: photoForm(upload) as unknown as PhotoUploadBody,
      }),
  );
  // 409 `ID_CONFLICT`: si la foto ya está en el álbum, tuya y con las mismas medidas, llegó.
  return await acceptIfAlreadyDone(uploaded, async () => {
    const stored = await findPhoto(tripId, upload.id);
    return stored !== null &&
      stored.mine &&
      stored.width === upload.width &&
      stored.height === upload.height &&
      stored.takenAt === upload.takenAt
      ? stored
      : null;
  });
};

/** Busca una foto en el álbum, página a página (un viaje tiene como mucho 1.000). */
async function findPhoto(tripId: string, photoId: string): Promise<Photo | null> {
  let cursor: string | null = null;
  do {
    const page = await listPhotos(tripId, cursor);
    if (!page.ok) return null;
    const found = page.data.photos.find((photo) => photo.id === photoId);
    if (found !== undefined) return found;
    cursor = page.data.nextCursor;
  } while (cursor !== null);
  return null;
}

/** Recoloca una foto (día y parada). */
export const updatePhoto = async (tripId: string, photoId: string, body: PhotoPlacement) =>
  await guarded(
    async () => await getApiClient().PATCH(ONE, { ...photoParams(tripId, photoId), body }),
  );

export const deletePhoto = async (tripId: string, photoId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(ONE, photoParams(tripId, photoId)),
  );

/**
 * Dirección de la foto o de su miniatura en la API. Se pide con la cabecera de la sesión (las
 * fotos nunca son públicas).
 */
export function photoUri(tripId: string, photoId: string, size: "image" | "thumb"): string {
  const path = ONE.replace("{tripId}", encodeURIComponent(tripId)).replace(
    "{photoId}",
    encodeURIComponent(photoId),
  );
  return `${apiBaseUrl()}${path}/${size === "image" ? "imagen" : "miniatura"}`;
}

const VIDEOS = "/v1/viajes/{tripId}/videos";
type VideoUploadBody = NonNullable<
  paths[typeof VIDEOS]["post"]["requestBody"]
>["content"]["multipart/form-data"];

/** Paso 1 de un vídeo: sus datos y la portada (un JPEG del móvil sin metadatos). */
export type VideoRecordInput = {
  id: string;
  dayNumber: number | null;
  stopId: string | null;
  memoryId: string | null;
  durationSeconds: number;
  width: number;
  height: number;
  poster: string;
};

/**
 * Paso 1 de la subida de un vídeo: crea su registro pendiente con el `id` del cliente. Repetirlo
 * con lo mismo devuelve lo guardado (con `ready: true` si el fichero ya llegó).
 */
export const createVideoRecord = async (tripId: string, video: VideoRecordInput) => {
  const form = new FormData();
  form.append("id", video.id);
  if (video.dayNumber !== null) form.append("dayNumber", String(video.dayNumber));
  if (video.stopId !== null) form.append("stopId", video.stopId);
  if (video.memoryId !== null) form.append("memoryId", video.memoryId);
  form.append("durationSeconds", String(video.durationSeconds));
  form.append("width", String(video.width));
  form.append("height", String(video.height));
  form.append(
    "poster",
    localFilePart({ uri: video.poster, name: `${video.id}-poster.jpg`, type: "image/jpeg" }),
  );
  return await guarded(
    async () =>
      await getUploadClient().POST(VIDEOS, {
        params: { path: { tripId } },
        body: form as unknown as VideoUploadBody,
      }),
  );
};

const VIDEO = "/v1/viajes/{tripId}/videos/{videoId}";

export type VideoList = Json<paths[typeof VIDEOS]["get"]["responses"][200]>;
export type Video = VideoList["videos"][number];

const videoParams = (tripId: string, videoId: string) => ({
  params: { path: { tripId, videoId } },
});

/** Una página de los vídeos listos del viaje (el mismo orden que las fotos). */
export const listVideos = async (tripId: string, cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET(VIDEOS, {
        params: {
          path: { tripId },
          query: { limit: PAGE_LIMIT, ...(cursor === null ? {} : { cursor }) },
        },
      }),
  );

/** Recoloca un vídeo (día y parada). */
export const updateVideo = async (tripId: string, videoId: string, body: PhotoPlacement) =>
  await guarded(
    async () => await getApiClient().PATCH(VIDEO, { ...videoParams(tripId, videoId), body }),
  );

export const deleteVideo = async (tripId: string, videoId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(VIDEO, videoParams(tripId, videoId)),
  );

/** Dirección (sin la base) del paso 2 de un vídeo: el fichero, con `PUT`. */
export const videoFilePath = (tripId: string, videoId: string) =>
  `/v1/viajes/${encodeURIComponent(tripId)}/videos/${encodeURIComponent(videoId)}/video`;

const DRAFT_PHOTOS = "/v1/mis-planes/{planId}/borrador/fotos";
type DraftPhotoBody = NonNullable<
  paths[typeof DRAFT_PHOTOS]["post"]["requestBody"]
>["content"]["multipart/form-data"];

/** Una foto nueva del borrador de un plan (p. ej. la copia difuminada). */
export type DraftPhotoInput = {
  id: string;
  stopId: string;
  blurredFrom?: string;
  width: number;
  height: number;
  image: string;
  thumb: string;
};

/**
 * Sube una foto nueva al álbum de una parada del borrador (la del viaje no cambia) con su `id` del
 * cliente, que es su `mediaId`: repetirla con lo mismo devuelve la guardada; con otra cosa, 409.
 */
export const uploadDraftPhoto = async (planId: string, photo: DraftPhotoInput) => {
  const form = new FormData();
  form.append("id", photo.id);
  form.append("stopId", photo.stopId);
  if (photo.blurredFrom !== undefined) form.append("blurredFrom", photo.blurredFrom);
  form.append("width", String(photo.width));
  form.append("height", String(photo.height));
  form.append(
    "image",
    localFilePart({ uri: photo.image, name: `${photo.id}.jpg`, type: "image/jpeg" }),
  );
  form.append(
    "thumb",
    localFilePart({ uri: photo.thumb, name: `${photo.id}-thumb.jpg`, type: "image/jpeg" }),
  );
  return await guarded(
    async () =>
      await getUploadClient().POST(DRAFT_PHOTOS, {
        params: { path: { planId } },
        body: form as unknown as DraftPhotoBody,
      }),
  );
};

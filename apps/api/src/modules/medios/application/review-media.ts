import { PHOTO_MAX_BYTES, THUMB_MAX_BYTES } from "@app/contracts";
import { DomainError, inspectJpegMetadata } from "@app/shared";
import { createTripMediaSource } from "./plan-media.js";
import type { MediosDeps } from "./photo-use-cases.js";
import { warnIfStorageHigh } from "./storage-warning.js";

/** Dónde quedan en R2 los dos ficheros (foto y miniatura) de una foto de reseña. */
export type ReviewPhotoKeys = { mainKey: string; previewKey: string };

export type ReviewPhotoFile = { body: ReadableStream; contentType: string; size: number };

/**
 * Puerto de `medios` para `comunidad`: los ficheros de las fotos de reseña, bajo
 * `reviews/<reviewId>/<mediaId>/` (las del álbum, `{main,preview}.jpg`; las subidas adjuntadas, en
 * una carpeta por copia). Las claves de cada foto las guarda su fila. Las subidas esperan en
 * `reviews/pending/<profileId>/<mediaId>/…` hasta que se adjuntan. Las filas son de `comunidad`;
 * quién puede ver cada foto lo decide `comunidad`.
 */
export interface ReviewMediaStore {
  putUpload(
    profileId: string,
    mediaId: string,
    files: { image: ArrayBuffer; thumb: ArrayBuffer },
  ): Promise<ReviewPhotoKeys>;
  copyFromTrip(
    profileId: string,
    tripId: string,
    photoId: string,
    reviewId: string,
    mediaId: string,
  ): Promise<(ReviewPhotoKeys & { width: number; height: number }) | null>;
  hasTripPhoto(profileId: string, tripId: string, photoId: string): Promise<boolean>;
  attachUpload(
    mediaId: string,
    profileId: string,
    reviewId: string,
  ): Promise<ReviewPhotoKeys | null>;
  discardUpload(profileId: string, mediaId: string): Promise<void>;
  /** El fichero de esa clave, solo si es de una foto de reseña. */
  serve(key: string): Promise<ReviewPhotoFile | null>;
  /** Borra exactamente esos ficheros (copias que no llegaron a confirmarse). */
  discard(copies: ReviewPhotoKeys[]): Promise<void>;
  remove(reviewId: string, mediaId: string): Promise<void>;
  deleteForReview(reviewId: string): Promise<void>;
}

const reviewPrefix = (reviewId: string) => `reviews/${reviewId}/`;
const keysUnder = (prefix: string): ReviewPhotoKeys => ({
  mainKey: `${prefix}main.jpg`,
  previewKey: `${prefix}preview.jpg`,
});
const reviewKeys = (reviewId: string, mediaId: string) =>
  keysUnder(`${reviewPrefix(reviewId)}${mediaId}/`);
const pendingKeys = (profileId: string, mediaId: string) =>
  keysUnder(`reviews/pending/${profileId}/${mediaId}/`);

type Deps = Pick<
  MediosDeps,
  | "repo"
  | "videos"
  | "memories"
  | "planMedia"
  | "members"
  | "storage"
  | "errorReporter"
  | "newId"
  | "now"
>;

export function createReviewMediaStore(deps: Deps): ReviewMediaStore {
  const source = createTripMediaSource(deps);
  /** Borra las claves sin que un fallo tape el error original. */
  const discard = async (keys: string[]) => {
    for (const key of keys) await deps.storage.delete(key).catch(() => undefined);
  };
  const exists = async (key: string) =>
    (await deps.storage.get(key, { offset: 0, length: 1 })) !== null;
  /** Copia los dos ficheros; si algo falla a medias, borra lo copiado. `false` si falta el origen. */
  const copyBoth = async (from: ReviewPhotoKeys, to: ReviewPhotoKeys): Promise<boolean> => {
    const attempted: string[] = [];
    try {
      attempted.push(to.mainKey);
      await deps.storage.copy(from.mainKey, to.mainKey);
      attempted.push(to.previewKey);
      await deps.storage.copy(from.previewKey, to.previewKey);
      return true;
    } catch (error) {
      await discard(attempted);
      // El origen ya no está (borrado a la vez): es una foto que falta, no un fallo.
      if (!(await exists(from.mainKey)) || !(await exists(from.previewKey))) return false;
      throw error;
    }
  };

  /** La foto del álbum de ese viaje, si `profileId` la puede ver; si no (o ya no es miembro), null. */
  const visibleTripPhoto = async (profileId: string, tripId: string, photoId: string) => {
    let found;
    try {
      found = await source.getForPlan(profileId, tripId, [photoId]);
    } catch (error) {
      // Ya no es miembro del viaje: la foto no se puede usar, como si faltara.
      if (error instanceof DomainError && error.status === 404) return null;
      throw error;
    }
    const photo = found.find((m) => m.id === photoId && m.kind === "photo");
    return photo?.visibleToProfile ? photo : null;
  };

  return {
    async putUpload(profileId, mediaId, { image, thumb }) {
      if (image.byteLength > PHOTO_MAX_BYTES || thumb.byteLength > THUMB_MAX_BYTES) {
        throw new DomainError("FILE_TOO_LARGE", "El fichero es demasiado grande", 413);
      }
      for (const bytes of [image, thumb]) {
        if (inspectJpegMetadata(new Uint8Array(bytes)) !== "none") {
          throw new DomainError(
            "PHOTO_HAS_METADATA",
            "La foto lleva metadatos: hay que quitarlos antes",
            422,
          );
        }
      }
      const keys = pendingKeys(profileId, mediaId);
      try {
        await deps.storage.put(keys.mainKey, image, {
          contentType: "image/jpeg",
          size: image.byteLength,
        });
        await deps.storage.put(keys.previewKey, thumb, {
          contentType: "image/jpeg",
          size: thumb.byteLength,
        });
      } catch (error) {
        await discard([keys.mainKey, keys.previewKey]);
        throw error;
      }
      await warnIfStorageHigh(deps);
      return keys;
    },

    async copyFromTrip(profileId, tripId, photoId, reviewId, mediaId) {
      const photo = await visibleTripPhoto(profileId, tripId, photoId);
      if (photo === null) return null;
      const keys = reviewKeys(reviewId, mediaId);
      const from = { mainKey: photo.storageKey, previewKey: photo.thumbOrPosterKey };
      if (!(await copyBoth(from, keys))) return null;
      return { ...keys, width: photo.width, height: photo.height };
    },

    hasTripPhoto: async (profileId, tripId, photoId) =>
      (await visibleTripPhoto(profileId, tripId, photoId)) !== null,

    async attachUpload(mediaId, profileId, reviewId) {
      const from = pendingKeys(profileId, mediaId);
      if (!(await exists(from.mainKey))) return null;
      // Una carpeta por copia: dos guardados a la vez con la misma subida no escriben en las mismas
      // claves, y el que pierde (o su limpieza a medias) no borra los ficheros del que gana.
      const keys = keysUnder(`${reviewPrefix(reviewId)}${mediaId}/${deps.newId()}/`);
      return (await copyBoth(from, keys)) ? keys : null;
    },

    discardUpload: async (profileId, mediaId) => {
      const keys = pendingKeys(profileId, mediaId);
      await deps.storage.delete(keys.mainKey);
      await deps.storage.delete(keys.previewKey);
    },

    async serve(key) {
      if (!key.startsWith("reviews/") || key.startsWith("reviews/pending/")) return null;
      const stored = await deps.storage.get(key);
      if (!stored) return null;
      return { body: stored.body, contentType: stored.contentType, size: stored.size };
    },

    discard: (copies) => discard(copies.flatMap((c) => [c.mainKey, c.previewKey])),

    remove: async (reviewId, mediaId) => {
      await deps.storage.deletePrefix(`${reviewPrefix(reviewId)}${mediaId}/`);
    },

    deleteForReview: (reviewId) => deps.storage.deletePrefix(reviewPrefix(reviewId)),
  };
}

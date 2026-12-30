import type { ProfileLink } from "@app/contracts";
import type { EligibleTrip } from "../domain/eligibility.js";

export type { EligibleTrip, TripRole } from "../domain/eligibility.js";

/**
 * Puerto que compone `app.ts` con `planes` (los viajes de `plan_uses`), `viajes` (fechas y zona
 * horaria) y `grupo` (rol y `leftAt`). La regla de quién reseña la aplica `domain/eligibility.ts`.
 */
export interface ReviewEligibility {
  tripsFor(profileId: string, planId: string): Promise<EligibleTrip[]>;
}

/** Lo que `comunidad` necesita saber de un plan; lo implementa `planes`. */
export type PlanFactsResult = {
  /** `null` en los planes de la app y si la cuenta se borró. */
  authorProfileId: string | null;
  /** Si entra en la lectura pública (publicado y no oculto ni retirado). */
  visible: boolean;
  /** El título de la versión publicada (o de la en curso si aún no hay publicada). */
  title: string;
  /** La versión publicada, si la hay. */
  publishedVersion: number | null;
};

export interface PlanFacts {
  of(planId: string): Promise<PlanFactsResult | null>;
}

export type ReviewPhotoFiles = { image: ArrayBuffer; thumb: ArrayBuffer };

/** Dónde quedan los ficheros de una foto de reseña en R2. */
export type ReviewMediaKeys = { mainKey: string; previewKey: string };

export type ReviewMediaFile = { body: ReadableStream; contentType: string; size: number };

/**
 * Los ficheros de las fotos de reseña; lo implementa `medios` bajo `reviews/<reviewId>/<mediaId>/`.
 * Las filas (`review_media`) son de `comunidad` y guardan las claves de cada foto.
 */
export interface ReviewMediaStore {
  /**
   * Guarda una foto subida, pendiente de adjuntar, solo para `profileId`. Mismos topes y misma
   * comprobación sin metadatos que las fotos difuminadas de un plan (413, 422 `PHOTO_HAS_METADATA`).
   */
  putUpload(profileId: string, mediaId: string, files: ReviewPhotoFiles): Promise<ReviewMediaKeys>;
  /**
   * Copia una foto del álbum del viaje a la reseña como `mediaId`. `null` si no es una foto de ese
   * viaje que `profileId` pueda ver (borrada, de un recuerdo `private` ajeno, o ya no es miembro).
   */
  copyFromTrip(
    profileId: string,
    tripId: string,
    photoId: string,
    reviewId: string,
    mediaId: string,
  ): Promise<(ReviewMediaKeys & { width: number; height: number }) | null>;
  /**
   * Copia una foto subida por `profileId` a la reseña; `null` si ya no está. Cada llamada copia a
   * claves nuevas: dos guardados a la vez con la misma subida no comparten ficheros.
   */
  attachUpload(
    mediaId: string,
    profileId: string,
    reviewId: string,
  ): Promise<ReviewMediaKeys | null>;
  /** Borra los ficheros de una foto subida (adjuntada ya o caducada). */
  discardUpload(profileId: string, mediaId: string): Promise<void>;
  /** El fichero de esa clave (de la fila de la foto), o `null` si no está. */
  serve(key: string): Promise<ReviewMediaFile | null>;
  /** Borra exactamente esos ficheros: copias de un guardado que no llegó a confirmarse. */
  discard(copies: ReviewMediaKeys[]): Promise<void>;
  /** Borra los ficheros de una foto de la reseña. */
  remove(reviewId: string, mediaId: string): Promise<void>;
  /** Borra los ficheros de todas las fotos de la reseña. */
  deleteForReview(reviewId: string): Promise<void>;
}

/** El nombre de una persona (o `null` si no existe); lo implementa `app.ts` sobre `perfil`. */
export interface AuthorNames {
  nameOf(profileId: string): Promise<string | null>;
}

/**
 * El enlace a la página de una persona: `username` solo con «Perfil público» encendido. `null` si
 * no existe o si borró la cuenta. Lo implementa `app.ts` sobre `perfil`.
 */
export interface ProfileLinks {
  linkOf(profileId: string): Promise<ProfileLink | null>;
}

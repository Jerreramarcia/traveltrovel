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
   * Si es una foto del álbum de ese viaje que `profileId` puede ver (la misma regla que
   * `copyFromTrip`): la difuminada de una foto del álbum tiene que salir de una así.
   */
  hasTripPhoto(profileId: string, tripId: string, photoId: string): Promise<boolean>;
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

/** Lo que sale de la cosa denunciada para el aviso y la bandeja; lo compone `app.ts`. */
export type TargetFacts = {
  /** `null` en los planes de la app y si la cuenta se borró: nadie a quien avisar. */
  authorProfileId: string | null;
  /** El título del plan (también para una foto) o el nombre de la lista. */
  title: string;
  /** Si se ve públicamente ahora (plan publicado y visible, foto en él, lista pública). */
  visible: boolean;
};

/** Lo que devuelve una acción de la moderación: a quién avisar y de qué. `null`: ya no existe. */
export type ModeratedTarget = { authorProfileId: string | null; title: string };

/** Las cosas denunciables que no son de `comunidad` (las reseñas sí lo son). */
export type ForeignTarget = {
  targetType: "plan" | "plan_media" | "list";
  targetId: string;
  /** El plan de una foto (de la denuncia); en los demás tipos, sin uso. */
  planId: string | null;
};

/**
 * Las acciones de la bandeja sobre lo que no es de `comunidad`: cada una la hace su módulo dueño
 * (`planes` y `guardados`). Lo cablea `app.ts`.
 */
export interface ModerationTargets {
  describe(target: ForeignTarget): Promise<TargetFacts | null>;
  /** Retira el plan (`removed`) con la norma como motivo. */
  hidePlan(planId: string, reason: string): Promise<ModeratedTarget | null>;
  /** Quita la foto o el vídeo del plan, en todas sus versiones, y la bloquea. */
  hidePlanMedia(planId: string, mediaId: string, reason: string): Promise<ModeratedTarget | null>;
  /** Quita «Plan probado». `false` si el plan no la tenía. */
  revokeBadge(planId: string): Promise<boolean>;
  /** La lista pasa a «Solo yo» y queda marcada: su dueña ya no puede volver a hacerla pública. */
  hideList(listId: string): Promise<ModeratedTarget | null>;
}

/** ¿Es revisora esta cuenta? El papel sigue en `planes.reviewers`. */
export interface ReviewerCheck {
  isReviewer(profileId: string): Promise<boolean>;
}

/** Las fotos y los vídeos que subió una persona a sus viajes (los ids de `medios`). */
export interface UploadedMedia {
  idsOf(profileId: string): Promise<string[]>;
}

/** El nombre de una parada de la versión publicada de un plan (por su id o su linaje), o `null`. */
export interface PlanStops {
  nameOf(planId: string, stopId: string): Promise<string | null>;
}

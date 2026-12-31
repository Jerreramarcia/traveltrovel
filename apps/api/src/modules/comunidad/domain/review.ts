import { DomainError, type DomainEvent } from "@app/shared";
import type { ContentModerated, ReportResolved, StopNoticeCreated } from "./report.js";

/** Etiquetas de «¿Qué destacarías?» (las mismas que `REVIEW_TAGS` de los contratos). */
export const REVIEW_TAG_VALUES = [
  "exact_times",
  "current_prices",
  "easy_to_follow",
  "well_chosen",
  "unrealistic",
] as const;
export type ReviewTag = (typeof REVIEW_TAG_VALUES)[number];
/** Tope de fotos de una reseña; ningún vídeo. */
export const MAX_REVIEW_MEDIA = 6;
/** Tope del texto, en texto plano. */
export const MAX_REVIEW_TEXT = 1000;

/** Lo que escribe quien reseña; `M` es cómo pide cada foto. */
export type ReviewContentInput<M> = {
  stars: number;
  tags: readonly string[];
  text: string | null;
  media: M[];
};

export type ReviewStatus = "visible" | "hidden";
export type ReviewPeople = "none" | "blurred" | "permission";

/**
 * Una reseña de un plan. Guarda la copia del viaje con el que se usó (fechas y zona horaria): si
 * el viaje se borra después, la reseña sigue. Una oculta por moderación no se edita; si su autor
 * la borra, se vacía y queda la marca (`deletedByAuthor`), y esa persona ya no reseña ese plan.
 */
export type Review = {
  id: string;
  planId: string;
  authorProfileId: string;
  tripId: string;
  tripStartDate: string;
  tripEndDate: string;
  tripTimeZone: string;
  planVersion: number | null;
  stars: number;
  tags: ReviewTag[];
  text: string | null;
  status: ReviewStatus;
  deletedByAuthor: boolean;
  createdAt: Date;
  editedAt: Date | null;
};

/** Una foto de reseña: subida y pendiente (`reviewId` `null`, 24 h) o ya de una reseña. */
export type ReviewMediaRow = {
  id: string;
  reviewId: string | null;
  uploaderProfileId: string;
  people: ReviewPeople;
  mainKey: string;
  previewKey: string;
  width: number;
  height: number;
  position: number;
  /**
   * La foto del álbum del viaje de la que salió la copia; `null` en una subida. Si quien la subió
   * al álbum borra su cuenta, la copia se quita de la reseña.
   */
  sourceMediaId: string | null;
  createdAt: Date;
};

/** Cuántas reseñas visibles hay de cada número de estrellas. */
export type Histogram = { 1: number; 2: number; 3: number; 4: number; 5: number };

export type RatingSummary = { average: number | null; count: number; histogram: Histogram };

/** Una foto subida que no se adjunta en este tiempo se borra (al subir o reseñar otra vez). */
export const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

const invalid = (message: string) => new DomainError("INVALID_REQUEST", message, 400);
const TAGS: ReadonlySet<string> = new Set(REVIEW_TAG_VALUES);

/**
 * Comprueba y deja limpio lo que escribe quien reseña: 1 a 5 estrellas, etiquetas conocidas (sin
 * repetir), texto plano de hasta 1000 caracteres (sin espacios a los lados; vacío es `null`) y
 * hasta 6 fotos. Lo de fuera de esas reglas es un 400.
 */
export function normalizeContent<M>(input: ReviewContentInput<M>): {
  stars: number;
  tags: ReviewTag[];
  text: string | null;
  media: M[];
} {
  if (!Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5) {
    throw invalid("Las estrellas van de 1 a 5");
  }
  if (input.tags.some((tag) => !TAGS.has(tag))) throw invalid("Etiqueta desconocida");
  const text = input.text?.trim() ?? "";
  if (text.length > MAX_REVIEW_TEXT) throw invalid("El texto es demasiado largo");
  if (input.media.length > MAX_REVIEW_MEDIA) throw invalid("Demasiadas fotos");
  return {
    stars: input.stars,
    tags: [...new Set(input.tags)] as ReviewTag[],
    text: text === "" ? null : text,
    media: input.media,
  };
}

export const emptyHistogram = (): Histogram => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

/** La nota: media de las estrellas visibles, sin redondear; `null` sin reseñas. */
export function summaryOf(histogram: Histogram): RatingSummary {
  const stars = [1, 2, 3, 4, 5] as const;
  const count = stars.reduce((sum, s) => sum + histogram[s], 0);
  const total = stars.reduce((sum, s) => sum + s * histogram[s], 0);
  return { average: count === 0 ? null : total / count, count, histogram: { ...histogram } };
}

/** El mes (`YYYY-MM`) en que empezó el viaje con el que se usó el plan. */
export const tripMonth = (review: Pick<Review, "tripStartDate">): string =>
  review.tripStartDate.slice(0, 7);

export type ReviewCursor = { createdAt: Date; id: string };

/** Cursor opaco de la lista: la última reseña de la página (por `createdAt` y luego `id`). */
export function encodeCursor(cursor: ReviewCursor): string {
  return btoa(`${cursor.createdAt.toISOString()}|${cursor.id}`)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeCursor(value: string): ReviewCursor {
  try {
    const [at, id] = atob(value.replaceAll("-", "+").replaceAll("_", "/")).split("|");
    const createdAt = new Date(at ?? "");
    if (!id || !/^[0-9a-f-]{36}$/.test(id) || Number.isNaN(createdAt.getTime())) throw new Error();
    return { createdAt, id };
  } catch {
    throw invalid("Cursor no válido");
  }
}

/** Se publica tras crear una reseña: `notificaciones` avisa al creador. */
export type ReviewCreated = DomainEvent & {
  type: "comunidad.ReviewCreated";
  planId: string;
  reviewId: string;
  /** `null` en los planes de la app (nadie a quien avisar). */
  planAuthorProfileId: string | null;
  planTitle: string;
};

/**
 * Se publica tras crear, editar las estrellas, borrar u ocultar una reseña: `planes` guarda su
 * copia de la nota. `average` sin redondear, `null` sin reseñas visibles.
 */
export type PlanRatingChanged = DomainEvent & {
  type: "comunidad.PlanRatingChanged";
  planId: string;
  average: number | null;
  count: number;
};

/**
 * Se publica una vez por persona, plan y viaje, al día siguiente del último día del viaje (en su zona
 * horaria): `notificaciones` le pregunta «¿Qué tal fue <plan>?».
 */
export type ReviewPromptDue = DomainEvent & {
  type: "comunidad.ReviewPromptDue";
  profileId: string;
  planId: string;
  planTitle: string;
  tripId: string;
};

export type ComunidadEvent =
  | ReviewCreated
  | PlanRatingChanged
  | ContentModerated
  | ReportResolved
  | StopNoticeCreated
  | ReviewPromptDue;

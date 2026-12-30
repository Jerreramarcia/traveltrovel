import type { Histogram, Review, ReviewCursor, ReviewMediaRow } from "../domain/review.js";

export type ReviewPageQuery = {
  /** Solo las que tienen alguna foto. */
  withPhotos: boolean;
  /** Sin las de estas autoras (los creadores que oculté). */
  excludeAuthors: string[];
  limit: number;
  /** La última de la página anterior. */
  after: ReviewCursor | null;
};

export type HiddenCreator = { profileId: string; createdAt: Date };

export interface ReviewRepository {
  /**
   * Crea la reseña. `false` (sin crear nada) si esa persona ya tiene una de ese plan, también si
   * otra petición la creó a la vez: lo garantiza el índice único `(plan_id, author_profile_id)`.
   */
  insert(review: Review): Promise<boolean>;
  findById(id: string): Promise<Review | null>;
  /** La reseña de esa persona en ese plan (visible u oculta), si la hay. */
  findByAuthor(planId: string, authorProfileId: string): Promise<Review | null>;
  /** Cambia estrellas, etiquetas, texto, estado, marca de borrada y `editedAt`. */
  update(review: Review): Promise<void>;
  /** Borra la reseña con las filas de sus fotos. */
  delete(id: string): Promise<void>;
  /** Las visibles del plan, de la más reciente a la más antigua (y por `id` descendente). */
  listVisible(planId: string, query: ReviewPageQuery): Promise<Review[]>;
  /** Cuántas visibles hay de cada número de estrellas. */
  histogram(planId: string): Promise<Histogram>;
  /** Cuántas reseñas ha creado esa persona desde `since` (para el tope diario). */
  countCreatedSince(authorProfileId: string, since: Date): Promise<number>;

  /** Crea filas de fotos (pendientes o ya de una reseña). Lanza si se repite un id. */
  insertMedia(rows: ReviewMediaRow[]): Promise<void>;
  findMedia(id: string): Promise<ReviewMediaRow | null>;
  /** Las fotos de esas reseñas, por reseña, `position` y luego `id`. */
  listMedia(reviewIds: string[]): Promise<ReviewMediaRow[]>;
  /** Adjunta una foto pendiente a una reseña, con sus claves nuevas y su posición. */
  attachMedia(
    id: string,
    reviewId: string,
    position: number,
    keys: Pick<ReviewMediaRow, "mainKey" | "previewKey">,
  ): Promise<void>;
  /** Cambia la posición de fotos que ya son de la reseña. */
  placeMedia(items: { id: string; position: number }[]): Promise<void>;
  /** Borra filas de fotos (los ids que no existen se ignoran). */
  deleteMedia(ids: string[]): Promise<void>;
  /** Las fotos pendientes de esa persona subidas antes de `before`. */
  listPendingBefore(uploaderProfileId: string, before: Date): Promise<ReviewMediaRow[]>;

  /** Idempotente. */
  hideCreator(profileId: string, hiddenProfileId: string, at: Date): Promise<void>;
  /** Idempotente. */
  unhideCreator(profileId: string, hiddenProfileId: string): Promise<void>;
  /** Los que ha ocultado, el más reciente primero. */
  listHiddenCreators(profileId: string): Promise<HiddenCreator[]>;

  /**
   * Ejecuta `fn` con un repositorio que opera en una sola transacción: si `fn` lanza, no queda
   * nada. Dentro hay que usar el repositorio recibido, no este.
   */
  withTransaction<T>(fn: (repo: ReviewRepository) => Promise<T>): Promise<T>;
}

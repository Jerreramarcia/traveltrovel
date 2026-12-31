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

/** Un «¿Qué tal fue?» enviado a una persona por un plan usado en un viaje. */
export type ReviewPrompt = { tripId: string; planId: string; profileId: string; sentAt: Date };

export interface ReviewRepository {
  /**
   * Crea la reseña. `false` (sin crear nada) si esa persona ya tiene una de ese plan, también si
   * otra petición la creó a la vez: lo garantiza el índice único `(plan_id, author_profile_id)`.
   */
  insert(review: Review): Promise<boolean>;
  findById(id: string): Promise<Review | null>;
  /** La reseña de esa persona en ese plan (visible u oculta), si la hay. */
  findByAuthor(planId: string, authorProfileId: string): Promise<Review | null>;
  /**
   * Escribe estrellas, etiquetas, texto, estado, marca de borrada y `editedAt` tal cual. Es para
   * la moderación (tarea 5) y los tests: lo que hace su autor va por `editVisible`,
   * `deleteVisible` y `emptyByAuthor`, que nunca tocan el estado.
   */
  update(review: Review): Promise<void>;
  /**
   * Su autor la edita: cambia estrellas, etiquetas, texto y `editedAt` solo si sigue visible.
   * `false` si no (la ocultaron entre la lectura y la escritura, o ya no existe).
   */
  editVisible(
    id: string,
    changes: Pick<Review, "stars" | "tags" | "text" | "editedAt">,
  ): Promise<boolean>;
  /** Borra la reseña, con las filas de sus fotos, solo si sigue visible. `false` si no. */
  deleteVisible(id: string): Promise<boolean>;
  /**
   * Borra la reseña esté como esté (visible u oculta), con las filas de sus fotos: es para el borrado
   * de la cuenta de su autora. Devuelve la reseña borrada, o `null` si ya no estaba.
   */
  deleteAny(id: string): Promise<Review | null>;
  /** Todas las reseñas de esa persona (también las ocultas), la más reciente primero. */
  listByAuthor(authorProfileId: string): Promise<Review[]>;
  /**
   * Borra las reseñas de un plan borrado (con las filas de sus fotos) y sus «¿Qué tal fue?».
   * Devuelve los ids de las reseñas borradas, para borrar sus ficheros.
   */
  deletePlan(planId: string): Promise<string[]>;
  /**
   * Borra de cualquier reseña las copias de esas fotos del álbum (`sourceMediaId`) y dice cuáles
   * eran, para borrar sus ficheros. La reseña sigue con las demás.
   */
  removeMediaBySource(sourceMediaIds: string[]): Promise<{ id: string; reviewId: string }[]>;
  /**
   * Olvida una cuenta borrada: su registro de reseñas creadas, sus «¿Qué tal fue?», sus fotos
   * subidas sin usar (las filas; los ficheros los borra quien llama) y los creadores ocultos en los
   * dos sentidos (a quién ocultó y quién la ocultó).
   */
  forgetProfile(profileId: string): Promise<void>;
  /**
   * Su autor borra una oculta: se vacía (texto y etiquetas) y queda la fila con la marca. Solo si
   * sigue oculta: una visible nunca queda vacía.
   */
  emptyByAuthor(id: string): Promise<void>;
  /**
   * Dentro de una transacción, la reserva para este plan hasta que termine: dos que escriben
   * reseñas del mismo plan van de una en una y la nota que recalcula la segunda ve a la primera.
   */
  lockPlan(planId: string): Promise<void>;
  /** Las visibles del plan, de la más reciente a la más antigua (y por `id` descendente). */
  listVisible(planId: string, query: ReviewPageQuery): Promise<Review[]>;
  /** Cuántas visibles hay de cada número de estrellas. */
  histogram(planId: string): Promise<Histogram>;
  /**
   * Apunta que esa persona creó una reseña del plan. El registro se queda aunque la reseña se borre:
   * de él salen el tope diario y si es la primera vez que reseña ese plan.
   */
  logCreation(profileId: string, planId: string, at: Date): Promise<void>;
  /** Cuántas reseñas ha creado esa persona desde `since`, también las que ya borró. */
  countCreationsSince(profileId: string, since: Date): Promise<number>;
  /** ¿Ha creado alguna vez esa persona una reseña de ese plan (aunque la borrase)? */
  hasCreated(profileId: string, planId: string): Promise<boolean>;

  /** Crea filas de fotos (pendientes o ya de una reseña). Lanza si se repite un id. */
  insertMedia(rows: ReviewMediaRow[]): Promise<void>;
  findMedia(id: string): Promise<ReviewMediaRow | null>;
  /** Las fotos de esas reseñas, por reseña, `position` y luego `id`. */
  listMedia(reviewIds: string[]): Promise<ReviewMediaRow[]>;
  /**
   * Adjunta una foto pendiente a una reseña, con sus claves nuevas y su posición. `false` (sin
   * tocar nada) si ya no está pendiente: otra petición se la llevó o no existe.
   */
  attachMedia(
    id: string,
    reviewId: string,
    position: number,
    keys: Pick<ReviewMediaRow, "mainKey" | "previewKey">,
  ): Promise<boolean>;
  /** Cambia la posición de fotos que ya son de la reseña. */
  placeMedia(items: { id: string; position: number }[]): Promise<void>;
  /** Borra filas de fotos (los ids que no existen se ignoran). */
  deleteMedia(ids: string[]): Promise<void>;
  /** Las fotos pendientes de esa persona subidas antes de `before`. */
  listPendingBefore(uploaderProfileId: string, before: Date): Promise<ReviewMediaRow[]>;

  /**
   * Apunta que a esa persona se le preguntó «¿Qué tal fue?» por ese plan y ese viaje. `false` (sin
   * tocar nada) si ya se le había preguntado, también si otra ejecución lo apuntó a la vez.
   */
  claimReviewPrompt(prompt: ReviewPrompt): Promise<boolean>;
  /** A quiénes se les preguntó ya por ese plan y ese viaje. */
  listPrompted(tripId: string, planId: string): Promise<string[]>;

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

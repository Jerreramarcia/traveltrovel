import type {
  CreateReviewInput,
  ProfileLink,
  Review as ReviewView,
  ReviewContent,
  ReviewList,
  ReviewMediaInput,
  ReviewPermission,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import { canReview, reviewableTrips, type EligibleTrip } from "../domain/eligibility.js";
import {
  PENDING_UPLOAD_TTL_MS,
  decodeCursor,
  encodeCursor,
  normalizeContent,
  summaryOf,
  tripMonth,
  type PlanRatingChanged,
  type RatingSummary,
  type Review,
  type ReviewCreated,
  type ReviewMediaRow,
  type ReviewPeople,
} from "../domain/review.js";
import type {
  AuthorNames,
  PlanFacts,
  PlanFactsResult,
  ProfileLinks,
  ReviewEligibility,
  ReviewMediaKeys,
  ReviewMediaFile,
  ReviewMediaStore,
  ReviewPhotoFiles,
} from "./ports.js";
import type { ReviewRepository } from "./review-repository.js";

export type ReviewUseCaseDeps = {
  repo: ReviewRepository;
  eligibility: ReviewEligibility;
  plans: PlanFacts;
  media: ReviewMediaStore;
  authors: AuthorNames;
  links: ProfileLinks;
  events: Pick<EventBus, "publish">;
  newId(): string;
  now(): Date;
};

/** Tope diario de reseñas por perfil, contado en la base (además del límite por minuto). */
export const REVIEWS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const notAllowed = () =>
  new DomainError("REVIEW_NOT_ALLOWED", "Solo pueden reseñar quienes viajaron con este plan", 403);
const alreadyReviewed = () => new DomainError("ALREADY_REVIEWED", "Ya has reseñado este plan", 409);
const mediaMissing = (mediaIds: string[]) =>
  new DomainError("REVIEW_MEDIA_MISSING", "Alguna foto ya no está", 409, { mediaIds });

/** El plan, si entra en la lectura pública; si no, 404. */
async function publicPlan(deps: ReviewUseCaseDeps, planId: string): Promise<PlanFactsResult> {
  const facts = await deps.plans.of(planId);
  if (!facts?.visible) throw notFound();
  return facts;
}

// --- Vista ----------------------------------------------------------------------------------------

type AuthorCache = Map<string, { name: string; profileLink: ProfileLink | null }>;

async function authorOf(deps: ReviewUseCaseDeps, profileId: string, cache: AuthorCache) {
  const cached = cache.get(profileId);
  if (cached) return cached;
  const author = {
    name: (await deps.authors.nameOf(profileId)) ?? "",
    profileLink: await deps.links.linkOf(profileId),
  };
  cache.set(profileId, author);
  return author;
}

async function viewOf(
  deps: ReviewUseCaseDeps,
  review: Review,
  media: ReviewMediaRow[],
  viewer: string | null,
  cache: AuthorCache = new Map(),
): Promise<ReviewView> {
  return {
    id: review.id,
    planId: review.planId,
    author: await authorOf(deps, review.authorProfileId, cache),
    stars: review.stars,
    tags: review.tags,
    text: review.text,
    media: media
      .filter((m) => m.reviewId === review.id)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((m) => ({ id: m.id, width: m.width, height: m.height })),
    tripMonth: tripMonth(review),
    edited: review.editedAt !== null,
    mine: viewer === review.authorProfileId,
    createdAt: review.createdAt.toISOString(),
  };
}

// --- Fotos ----------------------------------------------------------------------------------------

/** Las fotos subidas y sin adjuntar de esa persona con más de 24 h: filas y ficheros fuera. */
async function discardStaleUploads(deps: ReviewUseCaseDeps, profileId: string): Promise<void> {
  const before = new Date(deps.now().getTime() - PENDING_UPLOAD_TTL_MS);
  const stale = await deps.repo.listPendingBefore(profileId, before);
  if (stale.length === 0) return;
  await deps.repo.deleteMedia(stale.map((m) => m.id));
  for (const m of stale) await deps.media.discardUpload(profileId, m.id);
}

/** Lo que cambia en las filas de fotos de una reseña al guardarla. */
type PreparedMedia = {
  /** Copias nuevas de fotos del viaje. */
  inserts: ReviewMediaRow[];
  /** Subidas pendientes que pasan a la reseña (sus ficheros pendientes se borran después). */
  attaches: { id: string; position: number; keys: ReviewMediaKeys }[];
  /** Fotos que la reseña ya tenía y conserva, con su posición nueva. */
  keeps: { id: string; position: number }[];
  /** Fotos que la reseña tenía y ya no. */
  drops: ReviewMediaRow[];
};

/**
 * Comprueba y copia a la reseña las fotos que pide quien la escribe. Las subidas tienen que ser
 * suyas, sin adjuntar y de menos de 24 h; las del viaje, del viaje de la reseña y visibles para
 * ella, y lo mismo la foto de la que sale una subida difuminada (`sourceMediaId`). Si falta alguna,
 * borra lo copiado y responde 409 `REVIEW_MEDIA_MISSING` con sus ids.
 */
async function prepareMedia(
  deps: ReviewUseCaseDeps,
  profileId: string,
  review: Pick<Review, "id" | "tripId">,
  items: ReviewMediaInput[],
  current: ReviewMediaRow[],
): Promise<PreparedMedia> {
  const seen = new Set<string>();
  for (const item of items) {
    const key = item.kind === "trip" ? `trip:${item.photoId}` : `upload:${item.mediaId}`;
    if (seen.has(key)) throw new DomainError("INVALID_REQUEST", "Foto repetida", 400);
    seen.add(key);
  }
  const owned = new Map(current.map((m) => [m.id, m]));
  const cutoff = deps.now().getTime() - PENDING_UPLOAD_TTL_MS;
  const missing: string[] = [];
  const pending = new Map<string, ReviewMediaRow>();
  for (const item of items) {
    if (item.kind !== "upload" || owned.has(item.mediaId)) continue;
    const row = await deps.repo.findMedia(item.mediaId);
    const usable =
      row !== null &&
      row.reviewId === null &&
      row.uploaderProfileId === profileId &&
      row.createdAt.getTime() >= cutoff &&
      (row.sourceMediaId === null ||
        (await deps.media.hasTripPhoto(profileId, review.tripId, row.sourceMediaId)));
    if (usable) pending.set(item.mediaId, row);
    else missing.push(item.mediaId);
  }
  if (missing.length > 0) throw mediaMissing(missing);

  const prepared: PreparedMedia = { inserts: [], attaches: [], keeps: [], drops: [] };
  const now = deps.now();
  try {
    for (const [position, item] of items.entries()) {
      if (item.kind === "upload" && owned.has(item.mediaId)) {
        prepared.keeps.push({ id: item.mediaId, position });
      } else if (item.kind === "upload") {
        const keys = await deps.media.attachUpload(item.mediaId, profileId, review.id);
        if (!keys) missing.push(item.mediaId);
        else prepared.attaches.push({ id: item.mediaId, position, keys });
      } else {
        const id = deps.newId();
        const copy = await deps.media.copyFromTrip(
          profileId,
          review.tripId,
          item.photoId,
          review.id,
          id,
        );
        if (!copy) missing.push(item.photoId);
        else {
          prepared.inserts.push({
            id,
            reviewId: review.id,
            uploaderProfileId: profileId,
            people: item.people satisfies ReviewPeople,
            mainKey: copy.mainKey,
            previewKey: copy.previewKey,
            width: copy.width,
            height: copy.height,
            position,
            sourceMediaId: item.photoId,
            createdAt: now,
          });
        }
      }
    }
  } catch (error) {
    await discardCopies(deps, prepared);
    throw error;
  }
  if (missing.length > 0) {
    await discardCopies(deps, prepared);
    throw mediaMissing(missing);
  }
  const kept = new Set(prepared.keeps.map((k) => k.id));
  prepared.drops = current.filter((m) => !kept.has(m.id));
  return prepared;
}

/**
 * Borra los ficheros que copió este guardado sin que un fallo tape el error original. Solo los
 * suyos: cada copia tiene claves propias, así que un guardado que pierde la carrera con otro que
 * adjuntó la misma subida no toca los ficheros del que ganó.
 */
async function discardCopies(deps: ReviewUseCaseDeps, prepared: PreparedMedia) {
  const copies = [
    ...prepared.inserts.map((m) => ({ mainKey: m.mainKey, previewKey: m.previewKey })),
    ...prepared.attaches.map((a) => a.keys),
  ];
  await deps.media.discard(copies).catch(() => undefined);
}

/**
 * Aplica las fotos preparadas dentro de la transacción. Una subida que ya no está pendiente (otra
 * petición se la llevó después de `prepareMedia`) es REVIEW_MEDIA_MISSING y deshace todo.
 */
async function writeMedia(repo: ReviewRepository, reviewId: string, prepared: PreparedMedia) {
  await repo.deleteMedia(prepared.drops.map((m) => m.id));
  await repo.placeMedia(prepared.keeps);
  if (prepared.inserts.length > 0) await repo.insertMedia(prepared.inserts);
  const taken: string[] = [];
  for (const a of prepared.attaches) {
    if (!(await repo.attachMedia(a.id, reviewId, a.position, a.keys))) taken.push(a.id);
  }
  if (taken.length > 0) throw mediaMissing(taken);
}

/** Después de confirmar: fuera los ficheros pendientes adjuntados y los de las fotos quitadas. */
async function settleFiles(
  deps: ReviewUseCaseDeps,
  profileId: string,
  reviewId: string,
  prepared: PreparedMedia,
) {
  for (const a of prepared.attaches) await deps.media.discardUpload(profileId, a.id);
  for (const m of prepared.drops) await deps.media.remove(reviewId, m.id);
}

/** La nota de un plan y cuándo se calculó. */
export type TimedRating = { summary: RatingSummary; at: Date };

/**
 * La nota recalculada dentro de la transacción, con el plan reservado: su hora ordena las notas del
 * plan (las transacciones van de una en una), aunque después se publiquen al revés. `planes` usa
 * esa hora (`occurredAt`) para no dejar que una nota vieja pise la última.
 */
export async function ratingIn(
  deps: Pick<ReviewUseCaseDeps, "now">,
  tx: ReviewRepository,
  planId: string,
): Promise<TimedRating> {
  return { summary: summaryOf(await tx.histogram(planId)), at: deps.now() };
}

export async function publishRating(
  deps: Pick<ReviewUseCaseDeps, "events">,
  planId: string,
  rating: TimedRating,
) {
  const event: PlanRatingChanged = {
    type: "comunidad.PlanRatingChanged",
    occurredAt: rating.at,
    planId,
    average: rating.summary.average,
    count: rating.summary.count,
  };
  await deps.events.publish(event);
}

// --- Casos de uso ---------------------------------------------------------------------------------

/**
 * Publica la reseña de quien viajó con el plan. La regla (spec §2.2.1) se comprueba aquí, antes de
 * la transacción; dentro se inserta confiando en el índice único `(plan_id, author_profile_id)`, y
 * la nota se recalcula en la misma transacción.
 */
export async function createReview(
  deps: ReviewUseCaseDeps,
  profileId: string,
  planId: string,
  input: CreateReviewInput,
): Promise<ReviewView> {
  const content = normalizeContent(input);
  const facts = await publicPlan(deps, planId);
  if (facts.authorProfileId === profileId) throw notAllowed();
  if (await deps.repo.findByAuthor(planId, profileId)) throw alreadyReviewed();
  const now = deps.now();
  const since = new Date(now.getTime() - DAY_MS);
  if ((await deps.repo.countCreationsSince(profileId, since)) >= REVIEWS_PER_DAY) {
    throw new DomainError("RATE_LIMITED", "Demasiadas reseñas hoy", 429);
  }
  const trips = await deps.eligibility.tripsFor(profileId, planId);
  const trip = trips.find(
    (t) => t.tripId === input.tripId && canReview([t], now.getTime(), false).allowed,
  );
  if (!trip) throw notAllowed();

  await discardStaleUploads(deps, profileId);
  const review: Review = {
    id: deps.newId(),
    planId,
    authorProfileId: profileId,
    tripId: trip.tripId,
    tripStartDate: trip.startDate,
    tripEndDate: trip.endDate,
    tripTimeZone: trip.timeZone,
    planVersion: trip.planVersion ?? facts.publishedVersion,
    stars: content.stars,
    tags: content.tags,
    text: content.text,
    status: "visible",
    deletedByAuthor: false,
    createdAt: now,
    editedAt: null,
  };
  const prepared = await prepareMedia(deps, profileId, review, content.media, []);
  let result: { rating: TimedRating; firstTime: boolean };
  try {
    result = await deps.repo.withTransaction(async (tx) => {
      // Con el plan reservado, la nota que se recalcula ve las reseñas de otros que acaban de entrar.
      await tx.lockPlan(planId);
      const firstTime = !(await tx.hasCreated(profileId, planId));
      if (!(await tx.insert(review))) throw alreadyReviewed();
      await tx.logCreation(profileId, planId, now);
      await writeMedia(tx, review.id, prepared);
      return { rating: await ratingIn(deps, tx, planId), firstTime };
    });
  } catch (error) {
    await deps.media.deleteForReview(review.id).catch(() => undefined);
    throw error;
  }
  await settleFiles(deps, profileId, review.id, prepared);
  // Al creador se le avisa una vez por persona y plan: volver a escribirla tras borrarla, no.
  if (result.firstTime) {
    const created: ReviewCreated = {
      type: "comunidad.ReviewCreated",
      occurredAt: deps.now(),
      planId,
      reviewId: review.id,
      planAuthorProfileId: facts.authorProfileId,
      planTitle: facts.title,
    };
    await deps.events.publish(created);
  }
  await publishRating(deps, planId, result.rating);
  return viewOf(deps, review, await deps.repo.listMedia([review.id]), profileId);
}

/** La reseña de su autor, visible; si no, 404 (otra persona, oculta o inexistente). */
async function myVisibleReview(deps: ReviewUseCaseDeps, profileId: string, reviewId: string) {
  const review = await deps.repo.findById(reviewId);
  if (review?.authorProfileId !== profileId || review.status !== "visible") throw notFound();
  return review;
}

/**
 * Su autor la edita cuando quiera y queda «editada». No vuelve a comprobar si puede reseñar. Una
 * oculta por moderación no se edita (404). Publica la nota si cambian las estrellas.
 */
export async function updateReview(
  deps: ReviewUseCaseDeps,
  profileId: string,
  reviewId: string,
  input: ReviewContent,
): Promise<ReviewView> {
  const content = normalizeContent(input);
  const review = await myVisibleReview(deps, profileId, reviewId);
  await discardStaleUploads(deps, profileId);
  const current = await deps.repo.listMedia([review.id]);
  const prepared = await prepareMedia(deps, profileId, review, content.media, current);
  const edited: Review = {
    ...review,
    stars: content.stars,
    tags: content.tags,
    text: content.text,
    editedAt: deps.now(),
  };
  let rating: TimedRating;
  try {
    rating = await deps.repo.withTransaction(async (tx) => {
      await tx.lockPlan(review.planId);
      // Solo si sigue visible: si la moderación la ocultó entre medias, sigue oculta y es un 404.
      const { stars, tags, text, editedAt } = edited;
      if (!(await tx.editVisible(review.id, { stars, tags, text, editedAt }))) throw notFound();
      await writeMedia(tx, review.id, prepared);
      return await ratingIn(deps, tx, review.planId);
    });
  } catch (error) {
    await discardCopies(deps, prepared);
    throw error;
  }
  await settleFiles(deps, profileId, review.id, prepared);
  if (edited.stars !== review.stars) await publishRating(deps, review.planId, rating);
  return viewOf(deps, edited, await deps.repo.listMedia([review.id]), profileId);
}

/**
 * Su autor la borra. Una visible se borra entera (con sus fotos) y la nota se recalcula. Una oculta
 * por moderación se vacía (texto, etiquetas y fotos) y queda con la marca `deletedByAuthor`: así
 * borrar y volver a escribir no deshace la moderación.
 */
export async function deleteReview(
  deps: ReviewUseCaseDeps,
  profileId: string,
  reviewId: string,
): Promise<void> {
  const review = await deps.repo.findById(reviewId);
  if (review?.authorProfileId !== profileId) throw notFound();
  if (review.status !== "visible" && review.deletedByAuthor) return;
  const outcome = await deps.repo.withTransaction(async (tx) => {
    await tx.lockPlan(review.planId);
    // Se decide con lo que hay ahora, no con lo leído: visible, se borra entera; oculta (también si
    // la ocultaron entre medias), se vacía con la marca; si ya no está, no queda nada que hacer.
    if (await tx.deleteVisible(review.id)) {
      return { kind: "deleted" as const, rating: await ratingIn(deps, tx, review.planId) };
    }
    if ((await tx.findById(review.id))?.status !== "hidden") return { kind: "gone" as const };
    await tx.emptyByAuthor(review.id);
    await tx.deleteMedia((await tx.listMedia([review.id])).map((m) => m.id));
    return { kind: "emptied" as const };
  });
  if (outcome.kind === "gone") return;
  await deps.media.deleteForReview(review.id);
  if (outcome.kind === "deleted") await publishRating(deps, review.planId, outcome.rating);
}

/** ¿Puede reseñar el plan quien mira? `trip` solo si puede: el primero que vale. */
async function permissionOf(
  deps: ReviewUseCaseDeps,
  viewer: string | null,
  planId: string,
  facts: PlanFactsResult,
): Promise<ReviewPermission> {
  const denied = (
    reason: NonNullable<ReviewPermission["reason"]>,
    myReviewId: string | null = null,
  ) => ({ allowed: false, reason, trip: null, trips: [], myReviewId }) satisfies ReviewPermission;
  if (viewer === null) return denied("no_session");
  if (facts.authorProfileId === viewer) return denied("author");
  const mine = await deps.repo.findByAuthor(planId, viewer);
  if (mine) return denied("already", mine.status === "visible" ? mine.id : null);
  const trips = await deps.eligibility.tripsFor(viewer, planId);
  const now = deps.now().getTime();
  const result = canReview(trips, now, false);
  if (!result.allowed) return denied(result.reason);
  const view = ({ tripId, startDate, endDate }: EligibleTrip) => ({ tripId, startDate, endDate });
  return {
    allowed: true,
    reason: null,
    trip: view(result.trip),
    trips: reviewableTrips(trips, now).map(view),
    myReviewId: null,
  };
}

/**
 * Nota, si quien mira puede reseñar y las reseñas visibles del plan («Más recientes»), sin las de
 * los creadores que ha ocultado. Se lee sin sesión. Un plan fuera de la lectura pública: 404.
 */
export async function listReviews(
  deps: ReviewUseCaseDeps,
  viewer: string | null,
  planId: string,
  query: { filter: "all" | "photos"; limit: number; cursor?: string },
): Promise<ReviewList> {
  const facts = await publicPlan(deps, planId);
  const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
  const excludeAuthors = viewer === null ? [] : await hiddenOf(deps, viewer);
  const rows = await deps.repo.listVisible(planId, {
    withPhotos: query.filter === "photos",
    excludeAuthors,
    limit: query.limit + 1,
    after,
  });
  const page = rows.slice(0, query.limit);
  const media = await deps.repo.listMedia(page.map((r) => r.id));
  const cache: AuthorCache = new Map();
  const reviews: ReviewView[] = [];
  for (const review of page) reviews.push(await viewOf(deps, review, media, viewer, cache));
  const last = page[page.length - 1];
  return {
    summary: summaryOf(await deps.repo.histogram(planId)),
    permission: await permissionOf(deps, viewer, planId, facts),
    reviews,
    nextCursor:
      rows.length > query.limit && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null,
  };
}

const hiddenOf = async (deps: ReviewUseCaseDeps, profileId: string) =>
  (await deps.repo.listHiddenCreators(profileId)).map((h) => h.profileId);

/**
 * Sube una foto para una reseña (la difuminada o una de la galería), sin metadatos. Queda pendiente
 * 24 h, solo para quien la subió. Puede subir quien puede reseñar el plan y quien edita su reseña
 * visible. Repetir el id devuelve la misma; un id de otra persona o ya adjuntado, 409.
 * La difuminada de una foto del álbum lleva `blurredFrom`: tiene que ser una foto que vea en un
 * viaje con el que puede reseñar el plan (o en el de su reseña, si la edita); si no, 403. Se guarda
 * como su origen (`sourceMediaId`), así se quita con ella si su dueña borra la cuenta (Ruling 12).
 */
export async function uploadReviewPhoto(
  deps: ReviewUseCaseDeps,
  profileId: string,
  planId: string,
  input: {
    id: string;
    width: number;
    height: number;
    people: ReviewPeople;
    blurredFrom?: string | undefined;
    files: () => Promise<ReviewPhotoFiles>;
  },
): Promise<{ mediaId: string }> {
  const facts = await publicPlan(deps, planId);
  const mine = await deps.repo.findByAuthor(planId, profileId);
  let trips: EligibleTrip[] = [];
  if (mine?.status !== "visible") {
    trips = mine ? [] : await deps.eligibility.tripsFor(profileId, planId);
    const isAuthor = facts.authorProfileId === profileId;
    if (mine || !canReview(trips, deps.now().getTime(), isAuthor).allowed) throw notAllowed();
  }
  const from = input.blurredFrom ?? null;
  if (from !== null) {
    // Los viajes con los que puede reseñar: el de su reseña al editarla; si no, los que valen.
    const now = deps.now().getTime();
    const tripIds =
      mine?.status === "visible"
        ? [mine.tripId]
        : trips.filter((t) => canReview([t], now, false).allowed).map((t) => t.tripId);
    let found = false;
    for (const tripId of tripIds) {
      if (await deps.media.hasTripPhoto(profileId, tripId, from)) {
        found = true;
        break;
      }
    }
    if (!found) {
      throw new DomainError("FORBIDDEN", "Esa foto no es de tu viaje con este plan", 403);
    }
  }
  const replay = async () => {
    const existing = await deps.repo.findMedia(input.id);
    if (!existing) return null;
    if (existing.reviewId !== null || existing.uploaderProfileId !== profileId) {
      throw new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
    }
    return { mediaId: existing.id };
  };
  const repeated = await replay();
  if (repeated) return repeated;
  await discardStaleUploads(deps, profileId);
  const keys = await deps.media.putUpload(profileId, input.id, await input.files());
  try {
    await deps.repo.insertMedia([
      {
        id: input.id,
        reviewId: null,
        uploaderProfileId: profileId,
        people: input.people,
        ...keys,
        width: input.width,
        height: input.height,
        position: 0,
        sourceMediaId: from,
        createdAt: deps.now(),
      },
    ]);
  } catch (error) {
    // Otra petición con el mismo id llegó antes.
    const winner = await replay();
    if (winner) return winner;
    await deps.media.discardUpload(profileId, input.id).catch(() => undefined);
    throw error;
  }
  return { mediaId: input.id };
}

/** El fichero de una foto de una reseña visible de un plan público; si no, 404. */
export async function serveReviewMedia(
  deps: ReviewUseCaseDeps,
  reviewId: string,
  mediaId: string,
  variant: "main" | "preview",
): Promise<ReviewMediaFile> {
  const review = await deps.repo.findById(reviewId);
  if (review?.status !== "visible") throw notFound();
  const row = await deps.repo.findMedia(mediaId);
  if (row?.reviewId !== reviewId) throw notFound();
  if (!(await deps.plans.of(review.planId))?.visible) throw notFound();
  const file = await deps.media.serve(variant === "main" ? row.mainKey : row.previewKey);
  if (!file) throw notFound();
  return file;
}

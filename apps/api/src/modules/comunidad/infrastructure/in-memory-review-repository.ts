import type {
  HiddenCreator,
  ReviewPageQuery,
  ReviewPrompt,
  ReviewRepository,
} from "../application/review-repository.js";
import {
  emptyHistogram,
  type Histogram,
  type Review,
  type ReviewMediaRow,
} from "../domain/review.js";

type State = {
  reviews: Map<string, Review>;
  media: Map<string, ReviewMediaRow>;
  /** `profileId#hiddenProfileId` → fecha. */
  hidden: Map<string, Date>;
  creations: { profileId: string; planId: string; createdAt: Date }[];
  /** `tripId#planId#profileId` → fecha. */
  prompts: Map<string, Date>;
};

const newer = (a: Review, b: Review) =>
  b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);

/** Adaptador para tests: mismo contrato que el de Drizzle (`review-repository.contract.ts`). */
export class InMemoryReviewRepository implements ReviewRepository {
  private state: State = {
    reviews: new Map(),
    media: new Map(),
    hidden: new Map(),
    creations: [],
    prompts: new Map(),
  };
  private queue: Promise<unknown> = Promise.resolve();

  insert(review: Review): Promise<boolean> {
    for (const r of this.state.reviews.values()) {
      if (r.planId === review.planId && r.authorProfileId === review.authorProfileId) {
        return Promise.resolve(false);
      }
    }
    this.state.reviews.set(review.id, structuredClone(review));
    return Promise.resolve(true);
  }

  findById(id: string): Promise<Review | null> {
    const found = this.state.reviews.get(id);
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  findByAuthor(planId: string, authorProfileId: string): Promise<Review | null> {
    for (const r of this.state.reviews.values()) {
      if (r.planId === planId && r.authorProfileId === authorProfileId) {
        return Promise.resolve(structuredClone(r));
      }
    }
    return Promise.resolve(null);
  }

  update(review: Review): Promise<void> {
    const current = this.state.reviews.get(review.id);
    if (current) {
      this.state.reviews.set(review.id, {
        ...current,
        stars: review.stars,
        tags: [...review.tags],
        text: review.text,
        status: review.status,
        deletedByAuthor: review.deletedByAuthor,
        editedAt: review.editedAt,
      });
    }
    return Promise.resolve();
  }

  editVisible(
    id: string,
    changes: Pick<Review, "stars" | "tags" | "text" | "editedAt">,
  ): Promise<boolean> {
    const current = this.state.reviews.get(id);
    if (current?.status !== "visible") return Promise.resolve(false);
    this.state.reviews.set(id, {
      ...current,
      stars: changes.stars,
      tags: [...changes.tags],
      text: changes.text,
      editedAt: changes.editedAt,
    });
    return Promise.resolve(true);
  }

  deleteVisible(id: string): Promise<boolean> {
    if (this.state.reviews.get(id)?.status !== "visible") return Promise.resolve(false);
    this.state.reviews.delete(id);
    for (const [mediaId, m] of this.state.media) {
      if (m.reviewId === id) this.state.media.delete(mediaId);
    }
    return Promise.resolve(true);
  }

  deleteAny(id: string): Promise<Review | null> {
    const found = this.state.reviews.get(id);
    if (!found) return Promise.resolve(null);
    this.state.reviews.delete(id);
    for (const [mediaId, m] of this.state.media) {
      if (m.reviewId === id) this.state.media.delete(mediaId);
    }
    return Promise.resolve(structuredClone(found));
  }

  listByAuthor(authorProfileId: string): Promise<Review[]> {
    const rows = [...this.state.reviews.values()]
      .filter((r) => r.authorProfileId === authorProfileId)
      .sort(newer);
    return Promise.resolve(structuredClone(rows));
  }

  deletePlan(planId: string): Promise<string[]> {
    const ids = [...this.state.reviews.values()]
      .filter((r) => r.planId === planId)
      .map((r) => r.id);
    for (const id of ids) this.state.reviews.delete(id);
    const gone = new Set(ids);
    for (const [mediaId, m] of this.state.media) {
      if (m.reviewId !== null && gone.has(m.reviewId)) this.state.media.delete(mediaId);
    }
    for (const key of [...this.state.prompts.keys()]) {
      if (key.split("#")[1] === planId) this.state.prompts.delete(key);
    }
    return Promise.resolve(ids);
  }

  removeMediaBySource(sourceMediaIds: string[]): Promise<{ id: string; reviewId: string }[]> {
    const wanted = new Set(sourceMediaIds);
    const removed: { id: string; reviewId: string }[] = [];
    for (const [id, m] of this.state.media) {
      if (m.reviewId === null || m.sourceMediaId === null || !wanted.has(m.sourceMediaId)) continue;
      this.state.media.delete(id);
      removed.push({ id, reviewId: m.reviewId });
    }
    return Promise.resolve(removed);
  }

  forgetProfile(profileId: string): Promise<void> {
    this.state.creations = this.state.creations.filter((c) => c.profileId !== profileId);
    for (const key of [...this.state.prompts.keys()]) {
      if (key.split("#")[2] === profileId) this.state.prompts.delete(key);
    }
    for (const [mediaId, m] of this.state.media) {
      if (m.reviewId === null && m.uploaderProfileId === profileId)
        this.state.media.delete(mediaId);
    }
    for (const key of [...this.state.hidden.keys()]) {
      if (key.split("#").includes(profileId)) this.state.hidden.delete(key);
    }
    return Promise.resolve();
  }

  emptyByAuthor(id: string): Promise<void> {
    const current = this.state.reviews.get(id);
    if (current?.status === "hidden") {
      this.state.reviews.set(id, { ...current, tags: [], text: null, deletedByAuthor: true });
    }
    return Promise.resolve();
  }

  /** Las transacciones de este adaptador ya van de una en una: no hace falta reservar nada. */
  lockPlan(): Promise<void> {
    return Promise.resolve();
  }

  listVisible(planId: string, query: ReviewPageQuery): Promise<Review[]> {
    const excluded = new Set(query.excludeAuthors);
    const withPhotos = new Set(
      [...this.state.media.values()].flatMap((m) => (m.reviewId === null ? [] : [m.reviewId])),
    );
    const after = query.after;
    const rows = [...this.state.reviews.values()]
      .filter(
        (r) =>
          r.planId === planId &&
          r.status === "visible" &&
          !excluded.has(r.authorProfileId) &&
          (!query.withPhotos || withPhotos.has(r.id)) &&
          (after === null ||
            r.createdAt.getTime() < after.createdAt.getTime() ||
            (r.createdAt.getTime() === after.createdAt.getTime() && r.id < after.id)),
      )
      .sort(newer)
      .slice(0, query.limit);
    return Promise.resolve(structuredClone(rows));
  }

  histogram(planId: string): Promise<Histogram> {
    const histogram = emptyHistogram();
    for (const r of this.state.reviews.values()) {
      if (r.planId === planId && r.status === "visible") {
        histogram[r.stars as keyof Histogram] += 1;
      }
    }
    return Promise.resolve(histogram);
  }

  logCreation(profileId: string, planId: string, at: Date): Promise<void> {
    this.state.creations.push({ profileId, planId, createdAt: new Date(at) });
    return Promise.resolve();
  }

  countCreationsSince(profileId: string, since: Date): Promise<number> {
    const count = this.state.creations.filter(
      (c) => c.profileId === profileId && c.createdAt >= since,
    ).length;
    return Promise.resolve(count);
  }

  hasCreated(profileId: string, planId: string): Promise<boolean> {
    return Promise.resolve(
      this.state.creations.some((c) => c.profileId === profileId && c.planId === planId),
    );
  }

  claimReviewPrompt(prompt: ReviewPrompt): Promise<boolean> {
    const key = `${prompt.tripId}#${prompt.planId}#${prompt.profileId}`;
    if (this.state.prompts.has(key)) return Promise.resolve(false);
    this.state.prompts.set(key, new Date(prompt.sentAt));
    return Promise.resolve(true);
  }

  listPrompted(tripId: string, planId: string): Promise<string[]> {
    const prefix = `${tripId}#${planId}#`;
    return Promise.resolve(
      [...this.state.prompts.keys()]
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length)),
    );
  }

  insertMedia(rows: ReviewMediaRow[]): Promise<void> {
    const ids = new Set(rows.map((r) => r.id));
    if (ids.size !== rows.length || rows.some((r) => this.state.media.has(r.id))) {
      return Promise.reject(new Error("review media id already exists"));
    }
    for (const row of rows) this.state.media.set(row.id, structuredClone(row));
    return Promise.resolve();
  }

  findMedia(id: string): Promise<ReviewMediaRow | null> {
    const found = this.state.media.get(id);
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  listMedia(reviewIds: string[]): Promise<ReviewMediaRow[]> {
    const wanted = new Set(reviewIds);
    const rows = [...this.state.media.values()]
      .filter((m) => m.reviewId !== null && wanted.has(m.reviewId))
      .sort(
        (a, b) =>
          (a.reviewId ?? "").localeCompare(b.reviewId ?? "") ||
          a.position - b.position ||
          a.id.localeCompare(b.id),
      );
    return Promise.resolve(structuredClone(rows));
  }

  attachMedia(
    id: string,
    reviewId: string,
    position: number,
    keys: Pick<ReviewMediaRow, "mainKey" | "previewKey">,
  ): Promise<boolean> {
    const current = this.state.media.get(id);
    if (current?.reviewId !== null) return Promise.resolve(false);
    this.state.media.set(id, { ...current, reviewId, position, ...keys });
    return Promise.resolve(true);
  }

  placeMedia(items: { id: string; position: number }[]): Promise<void> {
    for (const item of items) {
      const current = this.state.media.get(item.id);
      if (current) this.state.media.set(item.id, { ...current, position: item.position });
    }
    return Promise.resolve();
  }

  deleteMedia(ids: string[]): Promise<void> {
    for (const id of ids) this.state.media.delete(id);
    return Promise.resolve();
  }

  listPendingBefore(uploaderProfileId: string, before: Date): Promise<ReviewMediaRow[]> {
    const rows = [...this.state.media.values()]
      .filter(
        (m) =>
          m.reviewId === null && m.uploaderProfileId === uploaderProfileId && m.createdAt < before,
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve(structuredClone(rows));
  }

  hideCreator(profileId: string, hiddenProfileId: string, at: Date): Promise<void> {
    const key = `${profileId}#${hiddenProfileId}`;
    if (!this.state.hidden.has(key)) this.state.hidden.set(key, at);
    return Promise.resolve();
  }

  unhideCreator(profileId: string, hiddenProfileId: string): Promise<void> {
    this.state.hidden.delete(`${profileId}#${hiddenProfileId}`);
    return Promise.resolve();
  }

  listHiddenCreators(profileId: string): Promise<HiddenCreator[]> {
    const rows: HiddenCreator[] = [];
    for (const [key, createdAt] of this.state.hidden) {
      const [owner, hidden] = key.split("#") as [string, string];
      if (owner === profileId) rows.push({ profileId: hidden, createdAt: new Date(createdAt) });
    }
    rows.sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() || a.profileId.localeCompare(b.profileId),
    );
    return Promise.resolve(rows);
  }

  /**
   * Las transacciones van de una en una, como si cada una bloqueara lo que toca: cada llamada
   * espera su turno; dentro, `fn` recibe un repositorio cuyo `withTransaction` no vuelve a la cola.
   */
  withTransaction<T>(fn: (repo: ReviewRepository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot: State = {
        reviews: new Map(this.state.reviews),
        media: new Map(this.state.media),
        hidden: new Map(this.state.hidden),
        creations: [...this.state.creations],
        prompts: new Map(this.state.prompts),
      };
      const tx = Object.create(this) as InMemoryReviewRepository;
      tx.withTransaction = (inner) => inner(tx);
      try {
        return await fn(tx);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

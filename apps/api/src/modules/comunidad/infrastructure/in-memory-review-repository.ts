import type {
  HiddenCreator,
  ReviewPageQuery,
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
};

const newer = (a: Review, b: Review) =>
  b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);

/** Adaptador para tests: mismo contrato que el de Drizzle (`review-repository.contract.ts`). */
export class InMemoryReviewRepository implements ReviewRepository {
  private state: State = { reviews: new Map(), media: new Map(), hidden: new Map() };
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

  delete(id: string): Promise<void> {
    this.state.reviews.delete(id);
    for (const [mediaId, m] of this.state.media) {
      if (m.reviewId === id) this.state.media.delete(mediaId);
    }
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

  countCreatedSince(authorProfileId: string, since: Date): Promise<number> {
    let count = 0;
    for (const r of this.state.reviews.values()) {
      if (r.authorProfileId === authorProfileId && r.createdAt >= since) count += 1;
    }
    return Promise.resolve(count);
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
  ): Promise<void> {
    const current = this.state.media.get(id);
    if (current) this.state.media.set(id, { ...current, reviewId, position, ...keys });
    return Promise.resolve();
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

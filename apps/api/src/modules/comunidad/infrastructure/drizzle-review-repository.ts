import type { ReviewTag } from "@app/contracts";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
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
  type ReviewPeople,
  type ReviewStatus,
} from "../domain/review.js";
import { hiddenCreators, reviewCreations, reviewMedia, reviewPrompts, reviews } from "./schema.js";

/** La base o una transacción de ella: comparten la API. */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// Las columnas de estado, etiquetas y personas son `text`: los valores válidos los garantiza la
// aplicación.
const toReview = (row: typeof reviews.$inferSelect): Review => ({
  ...row,
  tags: row.tags as ReviewTag[],
  status: row.status as ReviewStatus,
});

const toMedia = (row: typeof reviewMedia.$inferSelect): ReviewMediaRow => ({
  ...row,
  people: row.people as ReviewPeople,
});

export class DrizzleReviewRepository implements ReviewRepository {
  constructor(private readonly db: Database) {}

  async insert(review: Review): Promise<boolean> {
    const inserted = await this.db
      .insert(reviews)
      .values(review)
      .onConflictDoNothing({ target: [reviews.planId, reviews.authorProfileId] })
      .returning({ id: reviews.id });
    return inserted.length > 0;
  }

  async findById(id: string): Promise<Review | null> {
    const [row] = await this.db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
    return row ? toReview(row) : null;
  }

  async findByAuthor(planId: string, authorProfileId: string): Promise<Review | null> {
    const [row] = await this.db
      .select()
      .from(reviews)
      .where(and(eq(reviews.planId, planId), eq(reviews.authorProfileId, authorProfileId)))
      .limit(1);
    return row ? toReview(row) : null;
  }

  async update(review: Review): Promise<void> {
    await this.db
      .update(reviews)
      .set({
        stars: review.stars,
        tags: review.tags,
        text: review.text,
        status: review.status,
        deletedByAuthor: review.deletedByAuthor,
        editedAt: review.editedAt,
      })
      .where(eq(reviews.id, review.id));
  }

  async editVisible(
    id: string,
    changes: Pick<Review, "stars" | "tags" | "text" | "editedAt">,
  ): Promise<boolean> {
    // Nunca escribe `status`: si la moderación la ocultó entre medias, no cambia nada.
    const updated = await this.db
      .update(reviews)
      .set({
        stars: changes.stars,
        tags: changes.tags,
        text: changes.text,
        editedAt: changes.editedAt,
      })
      .where(and(eq(reviews.id, id), eq(reviews.status, "visible")))
      .returning({ id: reviews.id });
    return updated.length > 0;
  }

  async deleteVisible(id: string): Promise<boolean> {
    // Las filas de sus fotos se van en cascada.
    const deleted = await this.db
      .delete(reviews)
      .where(and(eq(reviews.id, id), eq(reviews.status, "visible")))
      .returning({ id: reviews.id });
    return deleted.length > 0;
  }

  async deleteAny(id: string): Promise<Review | null> {
    // Las filas de sus fotos se van en cascada.
    const [row] = await this.db.delete(reviews).where(eq(reviews.id, id)).returning();
    return row ? toReview(row) : null;
  }

  async listByAuthor(authorProfileId: string): Promise<Review[]> {
    const rows = await this.db
      .select()
      .from(reviews)
      .where(eq(reviews.authorProfileId, authorProfileId))
      .orderBy(desc(reviews.createdAt), desc(reviews.id));
    return rows.map(toReview);
  }

  async deletePlan(planId: string): Promise<string[]> {
    // Las filas de sus fotos se van en cascada.
    const deleted = await this.db
      .delete(reviews)
      .where(eq(reviews.planId, planId))
      .returning({ id: reviews.id });
    await this.db.delete(reviewPrompts).where(eq(reviewPrompts.planId, planId));
    return deleted.map((d) => d.id);
  }

  async removeMediaBySource(sourceMediaIds: string[]): Promise<{ id: string; reviewId: string }[]> {
    if (sourceMediaIds.length === 0) return [];
    const removed = await this.db
      .delete(reviewMedia)
      .where(
        and(inArray(reviewMedia.sourceMediaId, sourceMediaIds), isNotNull(reviewMedia.reviewId)),
      )
      .returning({ id: reviewMedia.id, reviewId: reviewMedia.reviewId });
    return removed.flatMap((r) => (r.reviewId ? [{ id: r.id, reviewId: r.reviewId }] : []));
  }

  async forgetProfile(profileId: string): Promise<void> {
    await this.db.delete(reviewCreations).where(eq(reviewCreations.profileId, profileId));
    await this.db.delete(reviewPrompts).where(eq(reviewPrompts.profileId, profileId));
    await this.db
      .delete(reviewMedia)
      .where(and(isNull(reviewMedia.reviewId), eq(reviewMedia.uploaderProfileId, profileId)));
    await this.db
      .delete(hiddenCreators)
      .where(
        or(eq(hiddenCreators.profileId, profileId), eq(hiddenCreators.hiddenProfileId, profileId)),
      );
  }

  async emptyByAuthor(id: string): Promise<void> {
    await this.db
      .update(reviews)
      .set({ tags: [], text: null, deletedByAuthor: true })
      // Nunca deja vacía una reseña visible.
      .where(and(eq(reviews.id, id), eq(reviews.status, "hidden")));
  }

  async lockPlan(planId: string): Promise<void> {
    // Bloqueo consultivo de la transacción: se suelta solo al confirmar o deshacer. La primera clave
    // separa estos bloqueos de los de otros módulos.
    await this.db.execute(
      sql`select pg_advisory_xact_lock(hashtext('comunidad.plan'), hashtext(${planId}))`,
    );
  }

  async listVisible(planId: string, query: ReviewPageQuery): Promise<Review[]> {
    const { after } = query;
    const rows = await this.db
      .select()
      .from(reviews)
      .where(
        and(
          eq(reviews.planId, planId),
          eq(reviews.status, "visible"),
          query.excludeAuthors.length > 0
            ? notInArray(reviews.authorProfileId, query.excludeAuthors)
            : undefined,
          query.withPhotos
            ? exists(
                this.db
                  .select({ one: sql`1` })
                  .from(reviewMedia)
                  .where(eq(reviewMedia.reviewId, reviews.id)),
              )
            : undefined,
          after
            ? or(
                lt(reviews.createdAt, after.createdAt),
                and(eq(reviews.createdAt, after.createdAt), lt(reviews.id, after.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(reviews.createdAt), desc(reviews.id))
      .limit(query.limit);
    return rows.map(toReview);
  }

  async histogram(planId: string): Promise<Histogram> {
    const rows = await this.db
      .select({ stars: reviews.stars, n: count() })
      .from(reviews)
      .where(and(eq(reviews.planId, planId), eq(reviews.status, "visible")))
      .groupBy(reviews.stars);
    const histogram = emptyHistogram();
    for (const row of rows) histogram[row.stars as keyof Histogram] = row.n;
    return histogram;
  }

  async logCreation(profileId: string, planId: string, at: Date): Promise<void> {
    await this.db.insert(reviewCreations).values({ profileId, planId, createdAt: at });
  }

  async countCreationsSince(profileId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(reviewCreations)
      .where(and(eq(reviewCreations.profileId, profileId), gte(reviewCreations.createdAt, since)));
    return row?.n ?? 0;
  }

  async hasCreated(profileId: string, planId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ one: sql`1` })
      .from(reviewCreations)
      .where(and(eq(reviewCreations.profileId, profileId), eq(reviewCreations.planId, planId)))
      .limit(1);
    return row !== undefined;
  }

  async claimReviewPrompt(prompt: ReviewPrompt): Promise<boolean> {
    const inserted = await this.db
      .insert(reviewPrompts)
      .values(prompt)
      .onConflictDoNothing()
      .returning({ profileId: reviewPrompts.profileId });
    return inserted.length > 0;
  }

  async listPrompted(tripId: string, planId: string): Promise<string[]> {
    const rows = await this.db
      .select({ profileId: reviewPrompts.profileId })
      .from(reviewPrompts)
      .where(and(eq(reviewPrompts.tripId, tripId), eq(reviewPrompts.planId, planId)));
    return rows.map((r) => r.profileId);
  }

  async insertMedia(rows: ReviewMediaRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(reviewMedia).values(rows);
  }

  async findMedia(id: string): Promise<ReviewMediaRow | null> {
    const [row] = await this.db.select().from(reviewMedia).where(eq(reviewMedia.id, id)).limit(1);
    return row ? toMedia(row) : null;
  }

  async listMedia(reviewIds: string[]): Promise<ReviewMediaRow[]> {
    if (reviewIds.length === 0) return [];
    const rows = await this.db
      .select()
      .from(reviewMedia)
      .where(inArray(reviewMedia.reviewId, reviewIds))
      .orderBy(asc(reviewMedia.reviewId), asc(reviewMedia.position), asc(reviewMedia.id));
    return rows.map(toMedia);
  }

  async attachMedia(
    id: string,
    reviewId: string,
    position: number,
    keys: Pick<ReviewMediaRow, "mainKey" | "previewKey">,
  ): Promise<boolean> {
    const attached = await this.db
      .update(reviewMedia)
      .set({ reviewId, position, mainKey: keys.mainKey, previewKey: keys.previewKey })
      .where(and(eq(reviewMedia.id, id), isNull(reviewMedia.reviewId)))
      .returning({ id: reviewMedia.id });
    return attached.length > 0;
  }

  async placeMedia(items: { id: string; position: number }[]): Promise<void> {
    for (const item of items) {
      await this.db
        .update(reviewMedia)
        .set({ position: item.position })
        .where(eq(reviewMedia.id, item.id));
    }
  }

  async deleteMedia(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.delete(reviewMedia).where(inArray(reviewMedia.id, ids));
  }

  async listPendingBefore(uploaderProfileId: string, before: Date): Promise<ReviewMediaRow[]> {
    const rows = await this.db
      .select()
      .from(reviewMedia)
      .where(
        and(
          isNull(reviewMedia.reviewId),
          eq(reviewMedia.uploaderProfileId, uploaderProfileId),
          lt(reviewMedia.createdAt, before),
        ),
      )
      .orderBy(asc(reviewMedia.createdAt), asc(reviewMedia.id));
    return rows.map(toMedia);
  }

  async hideCreator(profileId: string, hiddenProfileId: string, at: Date): Promise<void> {
    await this.db
      .insert(hiddenCreators)
      .values({ profileId, hiddenProfileId, createdAt: at })
      .onConflictDoNothing();
  }

  async unhideCreator(profileId: string, hiddenProfileId: string): Promise<void> {
    await this.db
      .delete(hiddenCreators)
      .where(
        and(
          eq(hiddenCreators.profileId, profileId),
          eq(hiddenCreators.hiddenProfileId, hiddenProfileId),
        ),
      );
  }

  async listHiddenCreators(profileId: string): Promise<HiddenCreator[]> {
    const rows = await this.db
      .select({ profileId: hiddenCreators.hiddenProfileId, createdAt: hiddenCreators.createdAt })
      .from(hiddenCreators)
      .where(eq(hiddenCreators.profileId, profileId))
      .orderBy(desc(hiddenCreators.createdAt), asc(hiddenCreators.hiddenProfileId));
    return rows;
  }

  withTransaction<T>(fn: (repo: ReviewRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleReviewRepository(tx)));
  }
}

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
import { hiddenCreators, reviewMedia, reviews } from "./schema.js";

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

  async delete(id: string): Promise<void> {
    // Las filas de sus fotos se van en cascada.
    await this.db.delete(reviews).where(eq(reviews.id, id));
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

  async countCreatedSince(authorProfileId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(reviews)
      .where(and(eq(reviews.authorProfileId, authorProfileId), gte(reviews.createdAt, since)));
    return row?.n ?? 0;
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
  ): Promise<void> {
    await this.db
      .update(reviewMedia)
      .set({ reviewId, position, mainKey: keys.mainKey, previewKey: keys.previewKey })
      .where(eq(reviewMedia.id, id));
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

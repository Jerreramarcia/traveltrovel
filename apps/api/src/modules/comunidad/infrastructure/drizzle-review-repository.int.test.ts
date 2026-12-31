import { sql } from "drizzle-orm";
import {
  describeReviewRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/review-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleReviewRepository } from "./drizzle-review-repository.js";
import { hiddenCreators, reviewCreations, reviewMedia, reviewPrompts, reviews } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeReviewRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const like = (column: unknown) => sql`${column}::text like ${`${TEST_ID_PREFIX}%`}`;
  return Promise.resolve({
    repo: new DrizzleReviewRepository(db),
    cleanup: async () => {
      try {
        // Las fotos de una reseña se van en cascada con ella.
        await db.delete(reviewMedia).where(like(reviewMedia.uploaderProfileId));
        await db.delete(reviews).where(like(reviews.authorProfileId));
        await db.delete(hiddenCreators).where(like(hiddenCreators.profileId));
        await db.delete(reviewCreations).where(like(reviewCreations.profileId));
        await db.delete(reviewPrompts).where(like(reviewPrompts.profileId));
      } finally {
        await conn.close();
      }
    },
  });
});

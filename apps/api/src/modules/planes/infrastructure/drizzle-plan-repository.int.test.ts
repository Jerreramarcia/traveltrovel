import { sql } from "drizzle-orm";
import { describePlanRepositoryContract } from "../application/plan-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { TEST_PLAN_ID_PREFIX } from "../testing/fixtures.js";
import { DrizzlePlanRepository } from "./drizzle-plan-repository.js";
import {
  blockedMedia,
  planDays,
  planDrafts,
  planReviews,
  planStops,
  planUses,
  planVersions,
  plans,
  reviewers,
} from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describePlanRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const like = `${TEST_PLAN_ID_PREFIX}%`;
  return Promise.resolve({
    repo: new DrizzlePlanRepository(db),
    cleanup: async () => {
      try {
        await db.delete(blockedMedia).where(sql`${blockedMedia.planId}::text like ${like}`);
        await db.delete(planReviews).where(sql`${planReviews.planId}::text like ${like}`);
        await db.delete(planUses).where(sql`${planUses.planId}::text like ${like}`);
        await db.delete(reviewers).where(sql`${reviewers.profileId}::text like ${like}`);
        await db.delete(planDrafts).where(sql`${planDrafts.planId}::text like ${like}`);
        await db.delete(planStops).where(sql`${planStops.planId}::text like ${like}`);
        await db.delete(planDays).where(sql`${planDays.planId}::text like ${like}`);
        await db.delete(planVersions).where(sql`${planVersions.planId}::text like ${like}`);
        await db.delete(plans).where(sql`${plans.id}::text like ${like}`);
      } finally {
        await conn.close();
      }
    },
  });
});

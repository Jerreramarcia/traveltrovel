import { sql } from "drizzle-orm";
import { describePlanRepositoryContract } from "../application/plan-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { TEST_PLAN_ID_PREFIX } from "../testing/fixtures.js";
import { DrizzlePlanRepository } from "./drizzle-plan-repository.js";
import { planDays, planDrafts, planStops, planVersions, plans } from "./schema.js";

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

import { sql } from "drizzle-orm";
import {
  describePlanMediaRepositoryContract,
  TEST_PLAN_MEDIA_ID_PREFIX,
} from "../application/plan-media-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzlePlanMediaRepository } from "./drizzle-plan-media-repository.js";
import { planMedia } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describePlanMediaRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzlePlanMediaRepository(db),
    cleanup: async () => {
      try {
        await db
          .delete(planMedia)
          .where(sql`${planMedia.id}::text like ${`${TEST_PLAN_MEDIA_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

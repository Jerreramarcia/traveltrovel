import { sql } from "drizzle-orm";
import { describeSearchIndexContract } from "../application/search-index.contract.js";
import { createDb } from "../../../platform/db.js";
import { TEST_PLAN_ID_PREFIX } from "../testing/fixtures.js";
import { PostgresSearchIndex } from "./postgres-search-index.js";
import { planSearch } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeSearchIndexContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const like = `${TEST_PLAN_ID_PREFIX}%`;
  return Promise.resolve({
    index: new PostgresSearchIndex(db),
    cleanup: async () => {
      try {
        await db.delete(planSearch).where(sql`${planSearch.planId}::text like ${like}`);
      } finally {
        await conn.close();
      }
    },
  });
});

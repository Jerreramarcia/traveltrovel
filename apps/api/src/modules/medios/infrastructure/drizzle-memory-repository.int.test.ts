import { sql } from "drizzle-orm";
import {
  describeMemoryRepositoryContract,
  TEST_MEMORY_ID_PREFIX,
} from "../application/memory-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleMemoryRepository } from "./drizzle-memory-repository.js";
import { memories } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeMemoryRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleMemoryRepository(db),
    cleanup: async () => {
      try {
        await db
          .delete(memories)
          .where(sql`${memories.id}::text like ${`${TEST_MEMORY_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

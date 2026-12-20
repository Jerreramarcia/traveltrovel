import { eq, sql } from "drizzle-orm";
import { profileRepositoryContract } from "../application/profile-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleProfileRepository } from "./drizzle-profile-repository.js";
import { profiles } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

/** La batería usa ids con este prefijo; la base es compartida, así que solo se borra eso. */
const TEST_ID_PREFIX = "00000000-0000-7000-8000-";

profileRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleProfileRepository(db),
    markDeleted: async (id: string, at: Date) => {
      await db.update(profiles).set({ deletedAt: at }).where(eq(profiles.id, id));
    },
    cleanup: async () => {
      try {
        await db.delete(profiles).where(sql`${profiles.id}::text like ${`${TEST_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

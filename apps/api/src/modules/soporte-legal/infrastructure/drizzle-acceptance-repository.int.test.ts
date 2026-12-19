import { sql } from "drizzle-orm";
import { acceptanceRepositoryContract } from "../application/acceptance-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleAcceptanceRepository } from "./drizzle-acceptance-repository.js";
import { acceptances } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

/** La batería usa ids con este prefijo; la base es compartida, así que solo se borra eso. */
const TEST_ID_PREFIX = "00000000-0000-7000-8000-";

acceptanceRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleAcceptanceRepository(db),
    cleanup: async () => {
      try {
        await db
          .delete(acceptances)
          .where(sql`${acceptances.profileId}::text like ${`${TEST_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

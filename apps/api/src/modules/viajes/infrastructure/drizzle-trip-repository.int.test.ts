import { sql } from "drizzle-orm";
import {
  describeTripRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/trip-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleTripRepository } from "./drizzle-trip-repository.js";
import { trips } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeTripRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleTripRepository(db),
    cleanup: async () => {
      try {
        // Las paradas caen en cascada.
        await db.delete(trips).where(sql`${trips.id}::text like ${`${TEST_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

import { sql } from "drizzle-orm";
import {
  describeSavedRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/saved-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleSavedRepository } from "./drizzle-saved-repository.js";
import { lists, savedPlaces, savedPlans } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeSavedRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const like = (column: unknown) => sql`${column}::text like ${`${TEST_ID_PREFIX}%`}`;
  return Promise.resolve({
    repo: new DrizzleSavedRepository(db),
    cleanup: async () => {
      try {
        // Los elementos se van en cascada con la lista y con el lugar.
        await db.delete(lists).where(like(lists.profileId));
        await db.delete(savedPlaces).where(like(savedPlaces.profileId));
        await db.delete(savedPlans).where(like(savedPlans.profileId));
      } finally {
        await conn.close();
      }
    },
  });
});

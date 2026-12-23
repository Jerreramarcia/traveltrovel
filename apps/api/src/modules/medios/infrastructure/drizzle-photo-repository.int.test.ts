import { sql } from "drizzle-orm";
import {
  describePhotoRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/photo-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzlePhotoRepository } from "./drizzle-photo-repository.js";
import { photos } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describePhotoRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzlePhotoRepository(db),
    cleanup: async () => {
      try {
        await db.delete(photos).where(sql`${photos.tripId}::text like ${`${TEST_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

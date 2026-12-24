import { sql } from "drizzle-orm";
import {
  describeVideoRepositoryContract,
  TEST_VIDEO_ID_PREFIX,
} from "../application/video-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleVideoRepository } from "./drizzle-video-repository.js";
import { videos } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeVideoRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleVideoRepository(db),
    cleanup: async () => {
      try {
        await db.delete(videos).where(sql`${videos.id}::text like ${`${TEST_VIDEO_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});

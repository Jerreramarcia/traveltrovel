import { sql } from "drizzle-orm";
import {
  describeNotificationRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/notification-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleNotificationRepository } from "./drizzle-notification-repository.js";
import { notifications } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeNotificationRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleNotificationRepository(db),
    cleanup: async () => {
      try {
        const like = `${TEST_ID_PREFIX}%`;
        await db
          .delete(notifications)
          .where(sql`${notifications.recipientProfileId}::text like ${like}`);
      } finally {
        await conn.close();
      }
    },
  });
});

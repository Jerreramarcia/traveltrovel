import { describe, expect, it } from "vitest";
import { listNotifications } from "../application/use-cases.js";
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

describe("listNotifications con cursor manipulado (postgres)", () => {
  it("rejects a well-formed date with a non-uuid id as 400, not a Postgres 22P02", async () => {
    const conn = createDb(databaseUrl);
    try {
      const deps = { repo: new DrizzleNotificationRepository(conn.db), now: () => new Date() };
      const iso = "2026-09-01T10:00:00.000Z";
      for (const id of ["-".repeat(36), "g".repeat(36)]) {
        const cursor = Buffer.from(`${iso}|${id}`).toString("base64url");
        await expect(
          listNotifications(deps, "00000000-0000-7000-8000-000000000001", cursor),
        ).rejects.toMatchObject({ status: 400 });
      }
    } finally {
      await conn.close();
    }
  });
});

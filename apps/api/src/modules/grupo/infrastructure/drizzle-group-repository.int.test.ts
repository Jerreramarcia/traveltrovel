import { sql } from "drizzle-orm";
import {
  describeGroupRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/group-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleGroupRepository } from "./drizzle-group-repository.js";
import { invitations, participants } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeGroupRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleGroupRepository(db),
    cleanup: async () => {
      try {
        const like = `${TEST_ID_PREFIX}%`;
        await db.delete(participants).where(sql`${participants.tripId}::text like ${like}`);
        await db.delete(invitations).where(sql`${invitations.tripId}::text like ${like}`);
      } finally {
        await conn.close();
      }
    },
  });
});

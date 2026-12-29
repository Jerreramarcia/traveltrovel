import { like } from "drizzle-orm";
import {
  describePendingDeletionsContract,
  TEST_KEY_PREFIX,
} from "../application/pending-deletions.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzlePendingDeletions } from "./drizzle-pending-deletions.js";
import { pendingDeletions } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describePendingDeletionsContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    pending: new DrizzlePendingDeletions(db),
    cleanup: async () => {
      try {
        await db.delete(pendingDeletions).where(like(pendingDeletions.key, `${TEST_KEY_PREFIX}%`));
      } finally {
        await conn.close();
      }
    },
  });
});

import { asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PendingDeletions } from "../../../platform/file-storage.js";
import { pendingDeletions } from "./schema.js";

export class DrizzlePendingDeletions implements PendingDeletions {
  constructor(private readonly db: PostgresJsDatabase) {}

  async add(key: string): Promise<void> {
    await this.db.insert(pendingDeletions).values({ key }).onConflictDoNothing();
  }

  async take(limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ key: pendingDeletions.key })
      .from(pendingDeletions)
      .orderBy(asc(pendingDeletions.createdAt), asc(pendingDeletions.key))
      .limit(limit);
    return rows.map((row) => row.key);
  }

  async remove(key: string): Promise<void> {
    await this.db.delete(pendingDeletions).where(eq(pendingDeletions.key, key));
  }
}

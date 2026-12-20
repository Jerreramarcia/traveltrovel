import { asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { AcceptanceRepository } from "../application/acceptance-repository.js";
import type { Acceptance } from "../domain/acceptance.js";
import { acceptances } from "./schema.js";

export class DrizzleAcceptanceRepository implements AcceptanceRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insertMany(rows: Acceptance[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(acceptances).values(rows).onConflictDoNothing();
  }

  async listByProfile(profileId: string): Promise<Acceptance[]> {
    return await this.db
      .select()
      .from(acceptances)
      .where(eq(acceptances.profileId, profileId))
      .orderBy(asc(acceptances.acceptedAt), asc(acceptances.document), asc(acceptances.version));
  }
}

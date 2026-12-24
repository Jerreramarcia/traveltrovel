import { asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { MemoryRepository } from "../application/memory-repository.js";
import type { Memory, MemoryChanges, MemoryVisibility } from "../domain/memory.js";
import { memories } from "./schema.js";

type MemoryRow = typeof memories.$inferSelect;

const toMemory = (row: MemoryRow): Memory => ({
  id: row.id,
  tripId: row.tripId,
  authorProfileId: row.authorProfileId,
  note: row.note,
  dayNumber: row.dayNumber,
  stopId: row.stopId,
  visibility: row.visibility as MemoryVisibility,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export class DrizzleMemoryRepository implements MemoryRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insert(m: Memory): Promise<boolean> {
    const inserted = await this.db
      .insert(memories)
      .values({ ...m })
      .onConflictDoNothing({ target: memories.id })
      .returning({ id: memories.id });
    return inserted.length > 0;
  }

  async find(id: string): Promise<Memory | null> {
    const [row] = await this.db.select().from(memories).where(eq(memories.id, id));
    return row ? toMemory(row) : null;
  }

  async update(id: string, changes: MemoryChanges, updatedAt: Date): Promise<Memory | null> {
    const [row] = await this.db
      .update(memories)
      .set({ ...changes, updatedAt })
      .where(eq(memories.id, id))
      .returning();
    return row ? toMemory(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(memories).where(eq(memories.id, id));
  }

  async listByTrip(tripId: string): Promise<Memory[]> {
    const rows = await this.db
      .select()
      .from(memories)
      .where(eq(memories.tripId, tripId))
      .orderBy(asc(memories.createdAt), asc(memories.id));
    return rows.map(toMemory);
  }

  async listByAuthor(profileId: string): Promise<Memory[]> {
    const rows = await this.db
      .select()
      .from(memories)
      .where(eq(memories.authorProfileId, profileId))
      .orderBy(asc(memories.createdAt), asc(memories.id));
    return rows.map(toMemory);
  }

  async forgetProfile(profileId: string): Promise<void> {
    await this.db
      .update(memories)
      .set({ authorProfileId: null })
      .where(eq(memories.authorProfileId, profileId));
  }

  async deleteTripData(tripId: string): Promise<void> {
    await this.db.delete(memories).where(eq(memories.tripId, tripId));
  }
}

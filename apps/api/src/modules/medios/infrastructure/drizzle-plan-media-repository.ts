import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PlanMediaRepository } from "../application/plan-media-repository.js";
import type { PlanMedia, PlanMediaKind, PlanPeople } from "../domain/plan-media.js";
import { planMedia } from "./schema.js";

type Row = typeof planMedia.$inferSelect;

const toPlanMedia = (row: Row): PlanMedia => ({
  id: row.id,
  planId: row.planId,
  version: row.version,
  stopId: row.stopId,
  kind: row.kind as PlanMediaKind,
  storageKey: row.storageKey,
  thumbOrPosterKey: row.thumbOrPosterKey,
  width: row.width,
  height: row.height,
  durationSeconds: row.durationSeconds,
  size: row.size,
  position: row.position,
  sourceMediaId: row.sourceMediaId,
  blurredFrom: row.blurredFrom,
  people: row.people as PlanPeople,
  createdAt: row.createdAt,
});

export class DrizzlePlanMediaRepository implements PlanMediaRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insertMany(items: PlanMedia[]): Promise<void> {
    if (items.length === 0) return;
    // Una sola sentencia: todo o nada.
    await this.db.insert(planMedia).values(items.map((m) => ({ ...m })));
  }

  async find(id: string): Promise<PlanMedia | null> {
    const [row] = await this.db.select().from(planMedia).where(eq(planMedia.id, id));
    return row ? toPlanMedia(row) : null;
  }

  async listForPlan(planId: string, version: number): Promise<PlanMedia[]> {
    const rows = await this.db
      .select()
      .from(planMedia)
      .where(and(eq(planMedia.planId, planId), eq(planMedia.version, version)))
      .orderBy(asc(planMedia.position), asc(planMedia.id));
    return rows.map(toPlanMedia);
  }

  async listBySources(sourceMediaIds: string[]): Promise<PlanMedia[]> {
    if (sourceMediaIds.length === 0) return [];
    const rows = await this.db
      .select()
      .from(planMedia)
      .where(
        or(
          inArray(planMedia.sourceMediaId, sourceMediaIds),
          inArray(planMedia.blurredFrom, sourceMediaIds),
        ),
      );
    return rows.map(toPlanMedia);
  }

  async deleteVersion(planId: string, version: number): Promise<void> {
    await this.db
      .delete(planMedia)
      .where(and(eq(planMedia.planId, planId), eq(planMedia.version, version)));
  }

  async deletePlan(planId: string): Promise<void> {
    await this.db.delete(planMedia).where(eq(planMedia.planId, planId));
  }

  async deleteMany(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.delete(planMedia).where(inArray(planMedia.id, ids));
  }

  async updatePlacement(
    items: { id: string; stopId: string | null; position: number; people: PlanPeople }[],
  ): Promise<void> {
    for (const { id, ...placement } of items) {
      await this.db.update(planMedia).set(placement).where(eq(planMedia.id, id));
    }
  }

  async totalBytes(): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`coalesce(sum(${planMedia.size}), 0)::float8` })
      .from(planMedia);
    return row?.total ?? 0;
  }
}

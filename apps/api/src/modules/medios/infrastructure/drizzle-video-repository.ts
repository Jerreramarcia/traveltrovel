import { and, asc, eq, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { VideoRepository } from "../application/video-repository.js";
import type { PhotoCursor } from "../application/photo-repository.js";
import type { PhotoPlacement } from "../domain/photo.js";
import type { Video } from "../domain/video.js";
import { videos } from "./schema.js";
import { afterCursor, takenAtOrder, toTakenAt } from "./taken-at.js";

type VideoRow = typeof videos.$inferSelect;

const toVideo = (row: VideoRow): Video => ({
  id: row.id,
  tripId: row.tripId,
  uploadedBy: row.uploadedBy,
  memoryId: row.memoryId,
  ready: row.ready,
  dayNumber: row.dayNumber,
  stopId: row.stopId,
  takenAt: toTakenAt(row.takenAt),
  durationSeconds: row.durationSeconds,
  width: row.width,
  height: row.height,
  size: row.size,
  storageKey: row.storageKey,
  posterKey: row.posterKey,
  createdAt: row.createdAt,
});

export class DrizzleVideoRepository implements VideoRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insert(v: Video): Promise<boolean> {
    const inserted = await this.db
      .insert(videos)
      .values({ ...v })
      .onConflictDoNothing({ target: videos.id })
      .returning({ id: videos.id });
    return inserted.length > 0;
  }

  async find(id: string): Promise<Video | null> {
    const [row] = await this.db.select().from(videos).where(eq(videos.id, id));
    return row ? toVideo(row) : null;
  }

  async markReady(
    id: string,
    file: { storageKey: string; size: number; durationSeconds: number },
  ): Promise<boolean> {
    const updated = await this.db
      .update(videos)
      .set({ ...file, ready: true })
      .where(and(eq(videos.id, id), eq(videos.ready, false)))
      .returning({ id: videos.id });
    return updated.length > 0;
  }

  async listPage(
    tripId: string,
    options: { after: PhotoCursor | null; limit: number },
  ): Promise<Video[]> {
    const rows = await this.db
      .select()
      .from(videos)
      .where(
        and(
          eq(videos.tripId, tripId),
          eq(videos.ready, true),
          options.after === null ? undefined : afterCursor(videos, options.after),
        ),
      )
      .orderBy(...takenAtOrder(videos))
      .limit(options.limit);
    return rows.map(toVideo);
  }

  async updatePlacement(id: string, placement: PhotoPlacement): Promise<Video | null> {
    const [row] = await this.db
      .update(videos)
      .set({ dayNumber: placement.dayNumber, stopId: placement.stopId })
      .where(eq(videos.id, id))
      .returning();
    return row ? toVideo(row) : null;
  }

  async listByTrip(tripId: string): Promise<Video[]> {
    const rows = await this.db
      .select()
      .from(videos)
      .where(eq(videos.tripId, tripId))
      .orderBy(asc(videos.createdAt), asc(videos.id));
    return rows.map(toVideo);
  }

  async listStalePending(tripId: string, before: Date): Promise<Video[]> {
    const rows = await this.db
      .select()
      .from(videos)
      .where(and(eq(videos.tripId, tripId), eq(videos.ready, false), lt(videos.createdAt, before)));
    return rows.map(toVideo);
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(videos).where(eq(videos.id, id));
  }

  async totalBytes(): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`coalesce(sum(${videos.size}), 0)::float8` })
      .from(videos);
    return row?.total ?? 0;
  }

  async listUploadedBy(profileId: string): Promise<Video[]> {
    const rows = await this.db
      .select()
      .from(videos)
      .where(eq(videos.uploadedBy, profileId))
      .orderBy(asc(videos.id));
    return rows.map(toVideo);
  }

  async forgetProfile(profileId: string): Promise<void> {
    await this.db.update(videos).set({ uploadedBy: null }).where(eq(videos.uploadedBy, profileId));
  }

  async deleteTripData(tripId: string): Promise<void> {
    await this.db.delete(videos).where(eq(videos.tripId, tripId));
  }
}

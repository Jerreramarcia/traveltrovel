import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PhotoCursor, PhotoRepository } from "../application/photo-repository.js";
import type { Photo, PhotoPlacement } from "../domain/photo.js";
import { photos } from "./schema.js";

type PhotoRow = typeof photos.$inferSelect;

/** La base o una transacción de ella: comparten la API. */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

/** Postgres devuelve `2027-03-11 09:15:00`; la API habla en `2027-03-11T09:15`. */
const toTakenAt = (value: string | null) =>
  value === null ? null : `${value.slice(0, 10)}T${value.slice(11, 16)}`;

const toPhoto = (row: PhotoRow): Photo => ({
  id: row.id,
  tripId: row.tripId,
  uploadedBy: row.uploadedBy,
  dayNumber: row.dayNumber,
  stopId: row.stopId,
  memoryId: row.memoryId,
  takenAt: toTakenAt(row.takenAt),
  storageKey: row.storageKey,
  thumbKey: row.thumbKey,
  width: row.width,
  height: row.height,
  size: row.size,
  createdAt: row.createdAt,
});

/** Por `takenAt` ascendente con las sin fecha al final, y luego `id`. */
const ORDER = [sql`${photos.takenAt} asc nulls last`, asc(photos.id)];

/** Lo que va detrás de `after` en ese orden. */
function afterCursor(after: PhotoCursor) {
  if (after.takenAt === null) return and(isNull(photos.takenAt), gt(photos.id, after.id));
  const at = sql`${after.takenAt}::timestamp`;
  return or(
    sql`${photos.takenAt} > ${at}`,
    and(sql`${photos.takenAt} = ${at}`, gt(photos.id, after.id)),
    isNull(photos.takenAt),
  );
}

export class DrizzlePhotoRepository implements PhotoRepository {
  constructor(private readonly db: Database) {}

  async insert(p: Photo): Promise<boolean> {
    // Si otra petición guarda el mismo id a la vez, esta espera a que acabe y no inserta.
    const inserted = await this.db
      .insert(photos)
      .values({
        id: p.id,
        tripId: p.tripId,
        uploadedBy: p.uploadedBy,
        dayNumber: p.dayNumber,
        stopId: p.stopId,
        memoryId: p.memoryId,
        takenAt: p.takenAt,
        storageKey: p.storageKey,
        thumbKey: p.thumbKey,
        width: p.width,
        height: p.height,
        size: p.size,
        createdAt: p.createdAt,
      })
      .onConflictDoNothing({ target: photos.id })
      .returning({ id: photos.id });
    return inserted.length > 0;
  }

  async find(id: string): Promise<Photo | null> {
    const [row] = await this.db.select().from(photos).where(eq(photos.id, id));
    return row ? toPhoto(row) : null;
  }

  async updatePlacement(id: string, placement: PhotoPlacement): Promise<Photo | null> {
    const [row] = await this.db
      .update(photos)
      .set({ dayNumber: placement.dayNumber, stopId: placement.stopId })
      .where(eq(photos.id, id))
      .returning();
    return row ? toPhoto(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(photos).where(eq(photos.id, id));
  }

  async countInTrip(tripId: string, options: { lock?: boolean } = {}): Promise<number> {
    if (options.lock) {
      // Sin fila del viaje en `medios`: un cerrojo de transacción por viaje hace de fila.
      await this.db.execute(
        sql`select pg_advisory_xact_lock(hashtext('medios.photos'), hashtext(${tripId}))`,
      );
    }
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(photos)
      .where(eq(photos.tripId, tripId));
    return row?.count ?? 0;
  }

  async totalBytes(): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`coalesce(sum(${photos.size}), 0)::float8` })
      .from(photos);
    return row?.total ?? 0;
  }

  async listPage(
    tripId: string,
    options: { after: PhotoCursor | null; limit: number },
  ): Promise<Photo[]> {
    const rows = await this.db
      .select()
      .from(photos)
      .where(
        and(
          eq(photos.tripId, tripId),
          options.after === null ? undefined : afterCursor(options.after),
        ),
      )
      .orderBy(...ORDER)
      .limit(options.limit);
    return rows.map(toPhoto);
  }

  async listAllInTrip(tripId: string): Promise<Photo[]> {
    const rows = await this.db
      .select()
      .from(photos)
      .where(eq(photos.tripId, tripId))
      .orderBy(...ORDER);
    return rows.map(toPhoto);
  }

  async listUploadedBy(profileId: string): Promise<Photo[]> {
    const rows = await this.db
      .select()
      .from(photos)
      .where(eq(photos.uploadedBy, profileId))
      .orderBy(...ORDER);
    return rows.map(toPhoto);
  }

  async forgetProfile(profileId: string): Promise<void> {
    await this.db.update(photos).set({ uploadedBy: null }).where(eq(photos.uploadedBy, profileId));
  }

  async deleteTripData(tripId: string): Promise<void> {
    await this.db.delete(photos).where(eq(photos.tripId, tripId));
  }

  withTransaction<T>(fn: (repo: PhotoRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzlePhotoRepository(tx)));
  }
}

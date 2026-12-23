import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Currency } from "@app/shared";
import type { BookingRepository } from "../application/booking-repository.js";
import type { Booking, BookingFile } from "../domain/booking.js";
import { bookingFiles, bookings } from "./schema.js";

type BookingRow = typeof bookings.$inferSelect;
type FileRow = typeof bookingFiles.$inferSelect;

/** La base o una transacción de ella: comparten la API. */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// Las columnas de tipo, visibilidad, formato y divisa son `text`: los valores válidos los
// garantiza la aplicación.
const toFile = (row: FileRow): BookingFile => ({
  id: row.id,
  bookingId: row.bookingId,
  storageKey: row.storageKey,
  contentType: row.contentType as BookingFile["contentType"],
  size: row.size,
  position: row.position,
});

const toBooking = (row: BookingRow, files: FileRow[]): Booking => ({
  id: row.id,
  tripId: row.tripId,
  ownerProfileId: row.ownerProfileId,
  visibility: row.visibility as Booking["visibility"],
  kind: row.kind as Booking["kind"],
  title: row.title,
  startDate: row.startDate,
  startTime: row.startTime,
  endDate: row.endDate,
  endTime: row.endTime,
  locator: row.locator,
  notes: row.notes,
  price:
    row.priceMinor === null || row.priceCurrency === null
      ? null
      : { amountMinor: row.priceMinor, currency: row.priceCurrency as Currency },
  code:
    row.codeText === null || row.codeFormat === null
      ? null
      : { text: row.codeText, format: row.codeFormat as NonNullable<Booking["code"]>["format"] },
  createdBy: row.createdBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  files: files.map(toFile).sort((a, b) => a.position - b.position),
});

/** Los campos que se escriben al crear y al editar (no `tripId` ni `createdAt` al editar). */
const fieldsOf = (b: Booking) => ({
  ownerProfileId: b.ownerProfileId,
  visibility: b.visibility,
  kind: b.kind,
  title: b.title,
  startDate: b.startDate,
  startTime: b.startTime,
  endDate: b.endDate,
  endTime: b.endTime,
  locator: b.locator,
  notes: b.notes,
  priceMinor: b.price?.amountMinor ?? null,
  priceCurrency: b.price?.currency ?? null,
  codeText: b.code?.text ?? null,
  codeFormat: b.code?.format ?? null,
  createdBy: b.createdBy,
  updatedAt: b.updatedAt,
});

export class DrizzleBookingRepository implements BookingRepository {
  constructor(private readonly db: Database) {}

  /** Junta cada reserva con sus ficheros en una sola consulta más. */
  private async withFiles(rows: BookingRow[]): Promise<Booking[]> {
    if (rows.length === 0) return [];
    const fileRows = await this.db
      .select()
      .from(bookingFiles)
      .where(
        inArray(
          bookingFiles.bookingId,
          rows.map((r) => r.id),
        ),
      );
    const byBooking = new Map<string, FileRow[]>();
    for (const f of fileRows) {
      byBooking.set(f.bookingId, [...(byBooking.get(f.bookingId) ?? []), f]);
    }
    return rows.map((r) => toBooking(r, byBooking.get(r.id) ?? []));
  }

  /** Por fecha, luego hora (sin hora primero), luego creación. */
  private async list(where: SQL | undefined): Promise<Booking[]> {
    const rows = await this.db
      .select()
      .from(bookings)
      .where(where)
      .orderBy(
        asc(bookings.startDate),
        sql`${bookings.startTime} asc nulls first`,
        asc(bookings.createdAt),
        asc(bookings.id),
      );
    return this.withFiles(rows);
  }

  async insertBooking(b: Booking): Promise<boolean> {
    // Si otra petición guarda el mismo id a la vez, esta espera a que acabe y no inserta.
    const inserted = await this.db
      .insert(bookings)
      .values({ id: b.id, tripId: b.tripId, createdAt: b.createdAt, ...fieldsOf(b) })
      .onConflictDoNothing({ target: bookings.id })
      .returning({ id: bookings.id });
    return inserted.length > 0;
  }

  async updateBooking(b: Booking): Promise<boolean> {
    const updated = await this.db
      .update(bookings)
      .set(fieldsOf(b))
      .where(eq(bookings.id, b.id))
      .returning({ id: bookings.id });
    return updated.length > 0;
  }

  async deleteBooking(id: string): Promise<void> {
    await this.db.delete(bookings).where(eq(bookings.id, id));
  }

  async findBooking(id: string, options: { lock?: boolean } = {}): Promise<Booking | null> {
    const query = this.db.select().from(bookings).where(eq(bookings.id, id));
    const rows = options.lock ? await query.for("update") : await query;
    const [found] = await this.withFiles(rows);
    return found ?? null;
  }

  listVisible(tripId: string, viewerProfileId: string): Promise<Booking[]> {
    return this.list(
      and(
        eq(bookings.tripId, tripId),
        or(eq(bookings.visibility, "group"), eq(bookings.ownerProfileId, viewerProfileId)),
      ),
    );
  }

  listPrivateOf(ownerProfileId: string, tripId?: string): Promise<Booking[]> {
    return this.list(
      and(
        eq(bookings.visibility, "private"),
        eq(bookings.ownerProfileId, ownerProfileId),
        tripId === undefined ? undefined : eq(bookings.tripId, tripId),
      ),
    );
  }

  listCreatedBy(profileId: string): Promise<Booking[]> {
    return this.list(eq(bookings.createdBy, profileId));
  }

  async forgetProfile(profileId: string): Promise<void> {
    const group = eq(bookings.visibility, "group");
    await this.db
      .update(bookings)
      .set({ ownerProfileId: null })
      .where(and(group, eq(bookings.ownerProfileId, profileId)));
    await this.db
      .update(bookings)
      .set({ createdBy: null })
      .where(and(group, eq(bookings.createdBy, profileId)));
  }

  async insertFile(f: BookingFile): Promise<boolean> {
    const inserted = await this.db
      .insert(bookingFiles)
      .values({
        id: f.id,
        bookingId: f.bookingId,
        storageKey: f.storageKey,
        contentType: f.contentType,
        size: f.size,
        position: f.position,
      })
      .onConflictDoNothing({ target: bookingFiles.id })
      .returning({ id: bookingFiles.id });
    return inserted.length > 0;
  }

  async findFile(id: string): Promise<BookingFile | null> {
    const [row] = await this.db.select().from(bookingFiles).where(eq(bookingFiles.id, id));
    return row ? toFile(row) : null;
  }

  async deleteFile(id: string): Promise<void> {
    await this.db.delete(bookingFiles).where(eq(bookingFiles.id, id));
  }

  async deleteTripData(tripId: string): Promise<void> {
    // Los ficheros se van en cascada.
    await this.db.delete(bookings).where(eq(bookings.tripId, tripId));
  }

  withTransaction<T>(fn: (repo: BookingRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleBookingRepository(tx)));
  }
}

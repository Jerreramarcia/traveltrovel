import type { Booking, BookingFile } from "../domain/booking.js";
import type { BookingRepository } from "../application/booking-repository.js";

/** Los ficheros van aparte: lo guardado lleva `files` vacío. */
type StoredBooking = Booking;

type State = {
  bookings: Map<string, StoredBooking>;
  files: Map<string, BookingFile>;
};

const copy = (b: StoredBooking): StoredBooking => ({
  ...b,
  price: b.price ? { ...b.price } : null,
  code: b.code ? { ...b.code } : null,
});

const withoutFiles = (b: Booking): StoredBooking => ({ ...copy(b), files: [] });

/** Por fecha, luego hora (sin hora primero), luego creación. */
const byStart = (a: Booking, b: Booking) =>
  a.startDate.localeCompare(b.startDate) ||
  (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
  a.createdAt.getTime() - b.createdAt.getTime() ||
  a.id.localeCompare(b.id);

export class InMemoryBookingRepository implements BookingRepository {
  private state: State = { bookings: new Map(), files: new Map() };
  private queue: Promise<unknown> = Promise.resolve();

  private full(b: StoredBooking): Booking {
    const files = [...this.state.files.values()]
      .filter((f) => f.bookingId === b.id)
      .sort((x, y) => x.position - y.position)
      .map((f) => ({ ...f }));
    return { ...copy(b), files };
  }

  private where(predicate: (b: StoredBooking) => boolean): Booking[] {
    return [...this.state.bookings.values()]
      .filter(predicate)
      .map((b) => this.full(b))
      .sort(byStart);
  }

  insertBooking(b: Booking): Promise<boolean> {
    if (this.state.bookings.has(b.id)) return Promise.resolve(false);
    this.state.bookings.set(b.id, withoutFiles(b));
    return Promise.resolve(true);
  }

  updateBooking(b: Booking): Promise<boolean> {
    const current = this.state.bookings.get(b.id);
    if (!current) return Promise.resolve(false);
    // Como en Postgres: el viaje y la creación no cambian.
    this.state.bookings.set(b.id, {
      ...withoutFiles(b),
      tripId: current.tripId,
      createdAt: current.createdAt,
    });
    return Promise.resolve(true);
  }

  deleteBooking(id: string): Promise<void> {
    this.state.bookings.delete(id);
    for (const [fileId, f] of this.state.files) {
      if (f.bookingId === id) this.state.files.delete(fileId);
    }
    return Promise.resolve();
  }

  /** En memoria las transacciones ya van de una en una: `lock` no hace falta. */
  findBooking(id: string): Promise<Booking | null> {
    const found = this.state.bookings.get(id);
    return Promise.resolve(found ? this.full(found) : null);
  }

  listVisible(tripId: string, viewerProfileId: string): Promise<Booking[]> {
    return Promise.resolve(
      this.where(
        (b) =>
          b.tripId === tripId && (b.visibility === "group" || b.ownerProfileId === viewerProfileId),
      ),
    );
  }

  listPrivateOf(ownerProfileId: string, tripId?: string): Promise<Booking[]> {
    return Promise.resolve(
      this.where(
        (b) =>
          b.visibility === "private" &&
          b.ownerProfileId === ownerProfileId &&
          (tripId === undefined || b.tripId === tripId),
      ),
    );
  }

  listCreatedBy(profileId: string): Promise<Booking[]> {
    return Promise.resolve(this.where((b) => b.createdBy === profileId));
  }

  forgetProfile(profileId: string): Promise<void> {
    for (const [id, b] of this.state.bookings) {
      if (b.visibility !== "group") continue;
      if (b.ownerProfileId !== profileId && b.createdBy !== profileId) continue;
      this.state.bookings.set(id, {
        ...b,
        ownerProfileId: b.ownerProfileId === profileId ? null : b.ownerProfileId,
        createdBy: b.createdBy === profileId ? null : b.createdBy,
      });
    }
    return Promise.resolve();
  }

  insertFile(f: BookingFile): Promise<boolean> {
    if (this.state.files.has(f.id)) return Promise.resolve(false);
    this.state.files.set(f.id, { ...f });
    return Promise.resolve(true);
  }

  findFile(id: string): Promise<BookingFile | null> {
    const found = this.state.files.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  deleteFile(id: string): Promise<void> {
    this.state.files.delete(id);
    return Promise.resolve();
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const [id, b] of this.state.bookings) {
      if (b.tripId === tripId) void this.deleteBooking(id);
    }
    return Promise.resolve();
  }

  /**
   * Las transacciones van de una en una, como si cada una bloqueara lo que toca: cada llamada
   * espera su turno; dentro, `fn` recibe un repositorio cuyo `withTransaction` no vuelve a la cola.
   */
  withTransaction<T>(fn: (repo: BookingRepository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot: State = {
        bookings: new Map(this.state.bookings),
        files: new Map(this.state.files),
      };
      const tx = Object.create(this) as InMemoryBookingRepository;
      tx.withTransaction = (inner) => inner(tx);
      try {
        return await fn(tx);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

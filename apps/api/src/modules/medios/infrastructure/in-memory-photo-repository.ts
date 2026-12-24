import type { PhotoCursor, PhotoRepository } from "../application/photo-repository.js";
import type { Photo, PhotoPlacement } from "../domain/photo.js";

/** Por `takenAt` ascendente con las sin fecha al final, y luego `id`. */
const byTakenAt = (a: Pick<Photo, "takenAt" | "id">, b: Pick<Photo, "takenAt" | "id">) => {
  if (a.takenAt !== b.takenAt) {
    if (a.takenAt === null) return 1;
    if (b.takenAt === null) return -1;
    return a.takenAt.localeCompare(b.takenAt);
  }
  return a.id.localeCompare(b.id);
};

export class InMemoryPhotoRepository implements PhotoRepository {
  private photos = new Map<string, Photo>();
  private queue: Promise<unknown> = Promise.resolve();

  insert(p: Photo): Promise<boolean> {
    if (this.photos.has(p.id)) return Promise.resolve(false);
    this.photos.set(p.id, { ...p });
    return Promise.resolve(true);
  }

  find(id: string): Promise<Photo | null> {
    const found = this.photos.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  updatePlacement(id: string, placement: PhotoPlacement): Promise<Photo | null> {
    const current = this.photos.get(id);
    if (!current) return Promise.resolve(null);
    const next = { ...current, dayNumber: placement.dayNumber, stopId: placement.stopId };
    this.photos.set(id, next);
    return Promise.resolve({ ...next });
  }

  delete(id: string): Promise<void> {
    this.photos.delete(id);
    return Promise.resolve();
  }

  /** En memoria las transacciones ya van de una en una: `lock` no hace falta. */
  countInTrip(tripId: string): Promise<number> {
    return Promise.resolve([...this.photos.values()].filter((p) => p.tripId === tripId).length);
  }

  totalBytes(): Promise<number> {
    return Promise.resolve([...this.photos.values()].reduce((sum, p) => sum + p.size, 0));
  }

  listPage(tripId: string, options: { after: PhotoCursor | null; limit: number }) {
    const { after, limit } = options;
    return Promise.resolve(
      [...this.photos.values()]
        .filter((p) => p.tripId === tripId && (after === null || byTakenAt(p, after) > 0))
        .sort(byTakenAt)
        .slice(0, limit)
        .map((p) => ({ ...p })),
    );
  }

  listAllInTrip(tripId: string): Promise<Photo[]> {
    return Promise.resolve(
      [...this.photos.values()]
        .filter((p) => p.tripId === tripId)
        .sort(byTakenAt)
        .map((p) => ({ ...p })),
    );
  }

  listUploadedBy(profileId: string): Promise<Photo[]> {
    return Promise.resolve(
      [...this.photos.values()]
        .filter((p) => p.uploadedBy === profileId)
        .sort(byTakenAt)
        .map((p) => ({ ...p })),
    );
  }

  forgetProfile(profileId: string): Promise<void> {
    for (const [id, p] of this.photos) {
      if (p.uploadedBy === profileId) this.photos.set(id, { ...p, uploadedBy: null });
    }
    return Promise.resolve();
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const [id, p] of this.photos) if (p.tripId === tripId) this.photos.delete(id);
    return Promise.resolve();
  }

  /**
   * Las transacciones van de una en una, como si cada una bloqueara lo que toca: cada llamada
   * espera su turno; dentro, `fn` recibe un repositorio cuyo `withTransaction` no vuelve a la cola.
   */
  withTransaction<T>(fn: (repo: PhotoRepository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot = new Map(this.photos);
      const tx = Object.create(this) as InMemoryPhotoRepository;
      tx.withTransaction = (inner) => inner(tx);
      try {
        return await fn(tx);
      } catch (error) {
        this.photos = snapshot;
        throw error;
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

import type { MemoryRepository } from "../application/memory-repository.js";
import type { Memory, MemoryChanges } from "../domain/memory.js";

const byCreated = (a: Memory, b: Memory) =>
  a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

export class InMemoryMemoryRepository implements MemoryRepository {
  private readonly memories = new Map<string, Memory>();

  insert(m: Memory): Promise<boolean> {
    if (this.memories.has(m.id)) return Promise.resolve(false);
    this.memories.set(m.id, { ...m });
    return Promise.resolve(true);
  }

  find(id: string): Promise<Memory | null> {
    const found = this.memories.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  update(id: string, changes: MemoryChanges, updatedAt: Date): Promise<Memory | null> {
    const current = this.memories.get(id);
    if (!current) return Promise.resolve(null);
    const next = { ...current, ...changes, updatedAt };
    this.memories.set(id, next);
    return Promise.resolve({ ...next });
  }

  delete(id: string): Promise<void> {
    this.memories.delete(id);
    return Promise.resolve();
  }

  listByTrip(tripId: string): Promise<Memory[]> {
    return Promise.resolve(
      [...this.memories.values()]
        .filter((m) => m.tripId === tripId)
        .sort(byCreated)
        .map((m) => ({ ...m })),
    );
  }

  listByAuthor(profileId: string): Promise<Memory[]> {
    return Promise.resolve(
      [...this.memories.values()]
        .filter((m) => m.authorProfileId === profileId)
        .sort(byCreated)
        .map((m) => ({ ...m })),
    );
  }

  forgetProfile(profileId: string): Promise<void> {
    for (const [id, m] of this.memories) {
      if (m.authorProfileId === profileId) this.memories.set(id, { ...m, authorProfileId: null });
    }
    return Promise.resolve();
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const [id, m] of this.memories) if (m.tripId === tripId) this.memories.delete(id);
    return Promise.resolve();
  }
}

import type { PendingDeletions } from "../../../platform/file-storage.js";

export class InMemoryPendingDeletions implements PendingDeletions {
  private readonly keys = new Set<string>();

  add(key: string): Promise<void> {
    this.keys.add(key);
    return Promise.resolve();
  }

  take(limit: number): Promise<string[]> {
    return Promise.resolve([...this.keys].slice(0, limit));
  }

  remove(key: string): Promise<void> {
    this.keys.delete(key);
    return Promise.resolve();
  }
}

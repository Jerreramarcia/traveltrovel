import type { VideoRepository } from "../application/video-repository.js";
import type { Video } from "../domain/video.js";

export class InMemoryVideoRepository implements VideoRepository {
  private readonly videos = new Map<string, Video>();

  insert(v: Video): Promise<boolean> {
    if (this.videos.has(v.id)) return Promise.resolve(false);
    this.videos.set(v.id, { ...v });
    return Promise.resolve(true);
  }

  find(id: string): Promise<Video | null> {
    const found = this.videos.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  markReady(
    id: string,
    file: { storageKey: string; size: number; durationSeconds: number },
  ): Promise<boolean> {
    const current = this.videos.get(id);
    if (!current || current.ready) return Promise.resolve(false);
    this.videos.set(id, { ...current, ...file, ready: true });
    return Promise.resolve(true);
  }

  listByTrip(tripId: string): Promise<Video[]> {
    return Promise.resolve(
      [...this.videos.values()]
        .filter((v) => v.tripId === tripId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
        .map((v) => ({ ...v })),
    );
  }

  listStalePending(tripId: string, before: Date): Promise<Video[]> {
    return Promise.resolve(
      [...this.videos.values()]
        .filter((v) => v.tripId === tripId && !v.ready && v.createdAt < before)
        .map((v) => ({ ...v })),
    );
  }

  delete(id: string): Promise<void> {
    this.videos.delete(id);
    return Promise.resolve();
  }

  totalBytes(): Promise<number> {
    return Promise.resolve([...this.videos.values()].reduce((sum, v) => sum + v.size, 0));
  }

  listUploadedBy(profileId: string): Promise<Video[]> {
    return Promise.resolve(
      [...this.videos.values()]
        .filter((v) => v.uploadedBy === profileId)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((v) => ({ ...v })),
    );
  }

  forgetProfile(profileId: string): Promise<void> {
    for (const [id, v] of this.videos) {
      if (v.uploadedBy === profileId) this.videos.set(id, { ...v, uploadedBy: null });
    }
    return Promise.resolve();
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const [id, v] of this.videos) if (v.tripId === tripId) this.videos.delete(id);
    return Promise.resolve();
  }
}

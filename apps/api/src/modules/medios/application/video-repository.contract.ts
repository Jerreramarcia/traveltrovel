import { afterEach, describe, expect, it } from "vitest";
import type { Video } from "../domain/video.js";
import type { VideoRepository } from "./video-repository.js";

type Subject = {
  repo: VideoRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_VIDEO_ID_PREFIX = "00000000-0000-7000-8d01-";

let counter = 0;
const nextId = () => `${TEST_VIDEO_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newVideo(overrides: Partial<Video> = {}): Video {
  const id = overrides.id ?? nextId();
  const tripId = overrides.tripId ?? nextId();
  return {
    id,
    tripId,
    uploadedBy: nextId(),
    memoryId: null,
    dayNumber: 2,
    stopId: nextId(),
    takenAt: "2027-03-11T09:15",
    durationSeconds: 12.345,
    width: 1280,
    height: 720,
    size: 4_500_000,
    storageKey: `trips/${tripId}/videos/${id}/a`,
    posterKey: `trips/${tripId}/videos/${id}/a-poster`,
    createdAt: NOW,
    ...overrides,
  };
}

/** La misma batería para cada implementación de `VideoRepository`. */
export function describeVideoRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`VideoRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda y lee un vídeo, también con los opcionales a null", async () => {
      const repo = await make();
      const v = newVideo();
      expect(await repo.insert(v)).toBe(true);
      expect(await repo.find(v.id)).toEqual(v);
      const bare = newVideo({
        uploadedBy: null,
        memoryId: null,
        dayNumber: null,
        stopId: null,
        takenAt: null,
      });
      await repo.insert(bare);
      expect(await repo.find(bare.id)).toEqual(bare);
      expect(await repo.find(nextId())).toBeNull();
    });

    it("insert con un id que ya existe no escribe y devuelve false", async () => {
      const repo = await make();
      const v = newVideo();
      await repo.insert(v);
      expect(await repo.insert({ ...v, width: 1 })).toBe(false);
      expect((await repo.find(v.id))?.width).toBe(1280);
    });

    it("delete y deleteTripData borran solo lo suyo", async () => {
      const repo = await make();
      const a = newVideo();
      const b = newVideo({ tripId: a.tripId });
      const other = newVideo();
      for (const v of [a, b, other]) await repo.insert(v);
      await repo.delete(a.id);
      expect(await repo.find(a.id)).toBeNull();
      expect(await repo.find(b.id)).toEqual(b);
      await repo.deleteTripData(a.tripId);
      expect(await repo.find(b.id)).toBeNull();
      expect(await repo.find(other.id)).toEqual(other);
    });

    it("totalBytes suma los tamaños (la base compartida solo permite comparar la diferencia)", async () => {
      const repo = await make();
      const before = await repo.totalBytes();
      await repo.insert(newVideo({ size: 1_000_000 }));
      await repo.insert(newVideo({ size: 2_000_000_000 }));
      expect((await repo.totalBytes()) - before).toBe(2_001_000_000);
    });

    it("listUploadedBy da solo los de esa cuenta y forgetProfile los deja sin autor", async () => {
      const repo = await make();
      const profile = nextId();
      const mine = newVideo({ uploadedBy: profile });
      const theirs = newVideo();
      await repo.insert(mine);
      await repo.insert(theirs);
      expect((await repo.listUploadedBy(profile)).map((v) => v.id)).toEqual([mine.id]);
      await repo.forgetProfile(profile);
      expect(await repo.listUploadedBy(profile)).toEqual([]);
      expect((await repo.find(mine.id))?.uploadedBy).toBeNull();
      expect((await repo.find(theirs.id))?.uploadedBy).toBe(theirs.uploadedBy);
    });
  });
}

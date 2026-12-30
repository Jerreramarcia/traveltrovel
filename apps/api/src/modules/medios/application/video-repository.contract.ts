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
    ready: true,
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

    it("una pendiente se guarda sin vídeo y markReady la deja lista una sola vez", async () => {
      const repo = await make();
      const pending = newVideo({ ready: false, storageKey: null, size: 0, durationSeconds: 0 });
      await repo.insert(pending);
      expect(await repo.find(pending.id)).toEqual(pending);
      const file = { storageKey: "trips/x/videos/y/b", size: 777, durationSeconds: 4.5 };
      expect(await repo.markReady(pending.id, file)).toBe(true);
      expect(await repo.find(pending.id)).toEqual({ ...pending, ...file, ready: true });
      expect(await repo.markReady(pending.id, { ...file, size: 1 })).toBe(false);
      expect((await repo.find(pending.id))?.size).toBe(777);
      expect(await repo.markReady(nextId(), file)).toBe(false);
    });

    it("listByTrip da todos los del viaje, listos y pendientes, por createdAt", async () => {
      const repo = await make();
      const tripId = nextId();
      const pend = { ready: false, storageKey: null, size: 0, durationSeconds: 0 };
      const late = newVideo({ tripId, createdAt: new Date("2026-12-20T12:00:00Z") });
      const early = newVideo({ tripId, ...pend, createdAt: new Date("2026-12-20T11:00:00Z") });
      const memoryId = nextId();
      const withMemory = newVideo({
        tripId,
        memoryId,
        createdAt: new Date("2026-12-20T13:00:00Z"),
      });
      const elsewhere = newVideo();
      for (const v of [late, early, withMemory, elsewhere]) await repo.insert(v);
      expect((await repo.listByTrip(tripId)).map((v) => v.id)).toEqual([
        early.id,
        late.id,
        withMemory.id,
      ]);
      expect((await repo.find(withMemory.id))?.memoryId).toBe(memoryId);
    });

    it("listStalePending da solo las pendientes del viaje más viejas que el corte", async () => {
      const repo = await make();
      const tripId = nextId();
      const pend = { ready: false, storageKey: null, size: 0, durationSeconds: 0 };
      const old = newVideo({ tripId, ...pend, createdAt: new Date("2026-12-18T10:00:00Z") });
      const fresh = newVideo({ tripId, ...pend, createdAt: new Date("2026-12-20T09:00:00Z") });
      const readyOld = newVideo({ tripId, createdAt: new Date("2026-12-18T10:00:00Z") });
      const elsewhere = newVideo({ ...pend, createdAt: new Date("2026-12-18T10:00:00Z") });
      for (const v of [old, fresh, readyOld, elsewhere]) await repo.insert(v);
      const stale = await repo.listStalePending(tripId, new Date("2026-12-19T10:00:00Z"));
      expect(stale.map((v) => v.id)).toEqual([old.id]);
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

    it("listPage da solo las listas del viaje, por takenAt (sin fecha al final) y luego id", async () => {
      const repo = await make();
      const tripId = nextId();
      const late = newVideo({ tripId, takenAt: "2027-03-12T10:00" });
      const noDate = newVideo({ tripId, takenAt: null });
      const early = newVideo({ tripId, takenAt: "2027-03-11T10:00" });
      const tie = newVideo({ tripId, takenAt: "2027-03-12T10:00" });
      const pending = newVideo({ tripId, ready: false, storageKey: null });
      for (const v of [late, noDate, early, tie, pending, newVideo()]) await repo.insert(v);

      const first = await repo.listPage(tripId, { after: null, limit: 2 });
      expect(first.map((v) => v.id)).toEqual([early.id, late.id]);
      const next = await repo.listPage(tripId, {
        after: { takenAt: late.takenAt, id: late.id },
        limit: 5,
      });
      expect(next.map((v) => v.id)).toEqual([tie.id, noDate.id]);
      expect(
        await repo.listPage(tripId, { after: { takenAt: null, id: noDate.id }, limit: 5 }),
      ).toEqual([]);
    });

    it("updatePlacement cambia día y parada; null si no existe", async () => {
      const repo = await make();
      const v = newVideo();
      await repo.insert(v);
      const moved = { ...v, dayNumber: null, stopId: null };
      expect(await repo.updatePlacement(v.id, { dayNumber: null, stopId: null })).toEqual(moved);
      expect(await repo.find(v.id)).toEqual(moved);
      expect(await repo.updatePlacement(nextId(), { dayNumber: 1, stopId: null })).toBeNull();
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

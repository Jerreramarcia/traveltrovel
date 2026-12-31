import { afterEach, describe, expect, it } from "vitest";
import type { Photo } from "../domain/photo.js";
import type { PhotoRepository } from "./photo-repository.js";

type Subject = {
  repo: PhotoRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8d00-";

let counter = 0;
/** Ids únicos por llamada: la base real se comparte entre tests. */
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newPhoto(overrides: Partial<Photo> = {}): Photo {
  const id = overrides.id ?? nextId();
  const tripId = overrides.tripId ?? nextId();
  return {
    id,
    tripId,
    uploadedBy: nextId(),
    dayNumber: 2,
    stopId: nextId(),
    memoryId: null,
    takenAt: "2027-03-11T09:15",
    storageKey: `trips/${tripId}/photos/${id}/a`,
    thumbKey: `trips/${tripId}/photos/${id}/a-thumb`,
    width: 2048,
    height: 1536,
    size: 812_345,
    createdAt: NOW,
    ...overrides,
  };
}

/** La misma batería para cada implementación de `PhotoRepository`. */
export function describePhotoRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`PhotoRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda cómo se colocó la foto; sin valor, la foto es igual que antes de guardarla", async () => {
      const repo = await make();
      const gps = newPhoto({ placedBy: "gps" });
      const plain = newPhoto();
      await repo.insert(gps);
      await repo.insert(plain);
      expect(await repo.find(gps.id)).toEqual(gps);
      expect(await repo.find(plain.id)).toEqual(plain);
    });

    it("guarda el recuerdo de la foto y listAllInTrip da todas las del viaje en orden", async () => {
      const repo = await make();
      const tripId = nextId();
      const memoryId = nextId();
      const late = newPhoto({ tripId, takenAt: "2027-03-12T09:00", memoryId });
      const early = newPhoto({ tripId, takenAt: "2027-03-11T09:00" });
      const undated = newPhoto({ tripId, takenAt: null });
      const elsewhere = newPhoto();
      for (const p of [late, undated, early, elsewhere]) await repo.insert(p);
      expect((await repo.find(late.id))?.memoryId).toBe(memoryId);
      expect((await repo.listAllInTrip(tripId)).map((p) => p.id)).toEqual([
        early.id,
        late.id,
        undated.id,
      ]);
    });

    it("guarda y lee una foto, también con los opcionales a null", async () => {
      const repo = await make();
      const p = newPhoto();
      expect(await repo.insert(p)).toBe(true);
      expect(await repo.find(p.id)).toEqual(p);
      const bare = newPhoto({ uploadedBy: null, dayNumber: null, stopId: null, takenAt: null });
      await repo.insert(bare);
      expect(await repo.find(bare.id)).toEqual(bare);
      expect(await repo.find(nextId())).toBeNull();
    });

    it("insert con un id que ya existe no escribe y devuelve false", async () => {
      const repo = await make();
      const p = newPhoto();
      await repo.insert(p);
      expect(await repo.insert({ ...p, width: 1 })).toBe(false);
      expect((await repo.find(p.id))?.width).toBe(2048);
    });

    it("updatePlacement cambia día y parada; null si no existe", async () => {
      const repo = await make();
      const p = newPhoto();
      await repo.insert(p);
      const moved = await repo.updatePlacement(p.id, { dayNumber: null, stopId: null });
      expect(moved).toEqual({ ...p, dayNumber: null, stopId: null });
      expect(await repo.find(p.id)).toEqual(moved);
      expect(await repo.updatePlacement(nextId(), { dayNumber: 1, stopId: null })).toBeNull();
    });

    it("updatePlacement con placedBy lo cambia; sin él, lo deja", async () => {
      const repo = await make();
      const p = newPhoto({ placedBy: "gps" });
      await repo.insert(p);
      await repo.updatePlacement(p.id, { dayNumber: 2, stopId: null });
      expect((await repo.find(p.id))?.placedBy).toBe("gps");
      const manual = await repo.updatePlacement(p.id, { dayNumber: 2, stopId: null }, "manual");
      expect(manual?.placedBy).toBe("manual");
      expect((await repo.find(p.id))?.placedBy).toBe("manual");
    });

    it("delete y deleteTripData borran solo lo suyo", async () => {
      const repo = await make();
      const a = newPhoto();
      const b = newPhoto({ tripId: a.tripId });
      const other = newPhoto();
      for (const p of [a, b, other]) await repo.insert(p);
      await repo.delete(a.id);
      expect(await repo.find(a.id)).toBeNull();
      expect(await repo.countInTrip(a.tripId)).toBe(1);
      await repo.deleteTripData(a.tripId);
      expect(await repo.countInTrip(a.tripId)).toBe(0);
      expect(await repo.find(other.id)).toEqual(other);
    });

    it("listPage ordena por takenAt (sin fecha al final) y luego id, y sigue desde el cursor", async () => {
      const repo = await make();
      const tripId = nextId();
      // Los ids crecen con el contador: el orden de inserción no es el de la lista.
      const noDate1 = newPhoto({ tripId, takenAt: null });
      const late = newPhoto({ tripId, takenAt: "2027-03-12T08:00" });
      const early = newPhoto({ tripId, takenAt: "2027-03-10T20:30" });
      const noDate2 = newPhoto({ tripId, takenAt: null });
      const sameA = newPhoto({ tripId, takenAt: "2027-03-11T10:00" });
      const sameB = newPhoto({ tripId, takenAt: "2027-03-11T10:00" });
      for (const p of [noDate1, late, early, noDate2, sameA, sameB, newPhoto()]) {
        await repo.insert(p);
      }
      const expected = [early, sameA, sameB, late, noDate1, noDate2].map((p) => p.id);
      const all = await repo.listPage(tripId, { after: null, limit: 10 });
      expect(all.map((p) => p.id)).toEqual(expected);

      const seen: string[] = [];
      let after: { takenAt: string | null; id: string } | null = null;
      for (;;) {
        const page = await repo.listPage(tripId, { after, limit: 2 });
        if (page.length === 0) break;
        expect(page.length).toBeLessThanOrEqual(2);
        seen.push(...page.map((p) => p.id));
        const last = page[page.length - 1] as Photo;
        after = { takenAt: last.takenAt, id: last.id };
      }
      expect(seen).toEqual(expected);
    });

    it("totalBytes suma los tamaños de las fotos (solo se compara la diferencia)", async () => {
      const repo = await make();
      const before = await repo.totalBytes();
      await repo.insert(newPhoto({ size: 1000 }));
      await repo.insert(newPhoto({ size: 234 }));
      expect((await repo.totalBytes()) - before).toBe(1234);
    });

    it("countInTrip con lock dentro de una transacción", async () => {
      const repo = await make();
      const p = newPhoto();
      await repo.insert(p);
      const counted = await repo.withTransaction((tx) => tx.countInTrip(p.tripId, { lock: true }));
      expect(counted).toBe(1);
    });

    it("withTransaction deshace lo escrito si fn lanza", async () => {
      const repo = await make();
      const p = newPhoto();
      await expect(
        repo.withTransaction(async (tx) => {
          await tx.insert(p);
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(await repo.find(p.id)).toBeNull();
    });

    it("listUploadedBy y forgetProfile", async () => {
      const repo = await make();
      const mine = newPhoto();
      const alsoMine = newPhoto({ uploadedBy: mine.uploadedBy });
      const other = newPhoto();
      for (const p of [mine, alsoMine, other]) await repo.insert(p);
      const uploader = mine.uploadedBy as string;
      expect((await repo.listUploadedBy(uploader)).map((p) => p.id).sort()).toEqual(
        [mine.id, alsoMine.id].sort(),
      );
      await repo.forgetProfile(uploader);
      expect(await repo.listUploadedBy(uploader)).toEqual([]);
      expect((await repo.find(mine.id))?.uploadedBy).toBeNull();
      expect(await repo.find(other.id)).toEqual(other);
    });
  });
}

import { afterEach, describe, expect, it } from "vitest";
import type { Memory } from "../domain/memory.js";
import type { MemoryRepository } from "./memory-repository.js";

type Subject = { repo: MemoryRepository; cleanup(): Promise<void> };

const NOW = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_MEMORY_ID_PREFIX = "00000000-0000-7000-8d02-";

let counter = 0;
const nextId = () => `${TEST_MEMORY_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: nextId(),
    tripId: nextId(),
    authorProfileId: nextId(),
    note: "Atardecer en el templo",
    dayNumber: 2,
    stopId: nextId(),
    visibility: "group",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/** La misma batería para cada implementación de `MemoryRepository`. */
export function describeMemoryRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`MemoryRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda y lee un recuerdo, también con los opcionales a null", async () => {
      const repo = await make();
      const m = newMemory();
      expect(await repo.insert(m)).toBe(true);
      expect(await repo.find(m.id)).toEqual(m);
      const bare = newMemory({ authorProfileId: null, note: null, stopId: null });
      await repo.insert(bare);
      expect(await repo.find(bare.id)).toEqual(bare);
      expect(await repo.find(nextId())).toBeNull();
    });

    it("insert con un id que ya existe no escribe y devuelve false", async () => {
      const repo = await make();
      const m = newMemory();
      await repo.insert(m);
      expect(await repo.insert({ ...m, note: "otra" })).toBe(false);
      expect((await repo.find(m.id))?.note).toBe("Atardecer en el templo");
    });

    it("update cambia solo lo pedido y devuelve null si no existe", async () => {
      const repo = await make();
      const m = newMemory();
      await repo.insert(m);
      const later = new Date("2026-12-21T10:00:00.000Z");
      const updated = await repo.update(m.id, { visibility: "private", note: null }, later);
      expect(updated).toEqual({ ...m, visibility: "private", note: null, updatedAt: later });
      expect(await repo.find(m.id)).toEqual(updated);
      expect(await repo.update(nextId(), { note: "x" }, later)).toBeNull();
    });

    it("listByTrip da solo los del viaje por createdAt; delete y deleteTripData borran lo suyo", async () => {
      const repo = await make();
      const tripId = nextId();
      const b = newMemory({ tripId, createdAt: new Date("2026-12-20T12:00:00.000Z") });
      const a = newMemory({ tripId, createdAt: new Date("2026-12-20T11:00:00.000Z") });
      const other = newMemory();
      for (const m of [b, a, other]) await repo.insert(m);
      expect((await repo.listByTrip(tripId)).map((m) => m.id)).toEqual([a.id, b.id]);
      await repo.delete(a.id);
      expect(await repo.find(a.id)).toBeNull();
      await repo.deleteTripData(tripId);
      expect(await repo.listByTrip(tripId)).toEqual([]);
      expect(await repo.find(other.id)).toEqual(other);
    });

    it("listByAuthor da solo los de esa cuenta y forgetProfile los deja sin autor", async () => {
      const repo = await make();
      const profile = nextId();
      const mine = newMemory({ authorProfileId: profile });
      const theirs = newMemory();
      await repo.insert(mine);
      await repo.insert(theirs);
      expect((await repo.listByAuthor(profile)).map((m) => m.id)).toEqual([mine.id]);
      await repo.forgetProfile(profile);
      expect(await repo.listByAuthor(profile)).toEqual([]);
      expect((await repo.find(mine.id))?.authorProfileId).toBeNull();
      expect((await repo.find(theirs.id))?.authorProfileId).toBe(theirs.authorProfileId);
    });
  });
}

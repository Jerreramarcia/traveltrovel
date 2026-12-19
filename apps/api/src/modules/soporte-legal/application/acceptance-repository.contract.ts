import { afterEach, describe, expect, it } from "vitest";
import type { AcceptanceRepository } from "./acceptance-repository.js";

type Subject = { repo: AcceptanceRepository; cleanup(): Promise<void> };

const T1 = new Date("2026-12-19T10:00:00.000Z");
const T2 = new Date("2026-12-19T11:00:00.000Z");

let counter = 0;
/** Ids únicos por llamada y con el prefijo que limpia el test de integración. */
function newProfileId(): string {
  counter += 1;
  return `00000000-0000-7000-8000-${String(counter).padStart(12, "0")}`;
}

/** Batería que debe pasar todo adaptador de AcceptanceRepository. */
export function acceptanceRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`AcceptanceRepository (${name})`, () => {
    const subjects: Subject[] = [];
    const create = async () => {
      const s = await makeSubject();
      subjects.push(s);
      return s;
    };
    afterEach(async () => {
      await Promise.all(subjects.splice(0).map((s) => s.cleanup()));
    });

    it("stores acceptances and lists them for the profile", async () => {
      const { repo } = await create();
      const profileId = newProfileId();
      await repo.insertMany([
        { profileId, document: "terminos-uso", version: "2026-12-19", acceptedAt: T1 },
        { profileId, document: "privacidad", version: "2026-12-19", acceptedAt: T1 },
      ]);
      const list = await repo.listByProfile(profileId);
      expect(list).toHaveLength(2);
      expect(list).toEqual(
        expect.arrayContaining([
          { profileId, document: "terminos-uso", version: "2026-12-19", acceptedAt: T1 },
          { profileId, document: "privacidad", version: "2026-12-19", acceptedAt: T1 },
        ]),
      );
    });

    it("does not duplicate an acceptance and keeps the first date", async () => {
      const { repo } = await create();
      const profileId = newProfileId();
      const row = { profileId, document: "privacidad", version: "2026-12-19" };
      await repo.insertMany([{ ...row, acceptedAt: T1 }]);
      await repo.insertMany([{ ...row, acceptedAt: T2 }]);
      expect(await repo.listByProfile(profileId)).toEqual([{ ...row, acceptedAt: T1 }]);
    });

    it("keeps a new version of a document next to the old one", async () => {
      const { repo } = await create();
      const profileId = newProfileId();
      await repo.insertMany([
        { profileId, document: "privacidad", version: "2026-12-19", acceptedAt: T1 },
        { profileId, document: "privacidad", version: "2027-01-01", acceptedAt: T2 },
      ]);
      expect((await repo.listByProfile(profileId)).map((a) => a.version)).toEqual([
        "2026-12-19",
        "2027-01-01",
      ]);
    });

    it("does not mix profiles", async () => {
      const { repo } = await create();
      const a = newProfileId();
      const b = newProfileId();
      await repo.insertMany([
        { profileId: a, document: "terminos-uso", version: "2026-12-19", acceptedAt: T1 },
      ]);
      expect(await repo.listByProfile(b)).toEqual([]);
    });

    it("accepts an empty batch", async () => {
      const { repo } = await create();
      await expect(repo.insertMany([])).resolves.toBeUndefined();
    });

    it("survives concurrent inserts of the same acceptance", async () => {
      const { repo } = await create();
      const profileId = newProfileId();
      const row = { profileId, document: "mayoria-edad", version: "2026-12-19", acceptedAt: T1 };
      await Promise.all(Array.from({ length: 5 }, () => repo.insertMany([row])));
      expect(await repo.listByProfile(profileId)).toHaveLength(1);
    });
  });
}

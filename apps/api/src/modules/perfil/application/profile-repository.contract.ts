import { afterEach, describe, expect, it } from "vitest";
import { defaultPreferences } from "../domain/profile.js";
import type { NewProfile, ProfileRepository } from "./profile-repository.js";

type Subject = {
  repo: ProfileRepository;
  /** Marca el perfil como borrado, como hará el borrado de cuenta. */
  markDeleted(id: string, at: Date): Promise<void>;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-19T10:00:00.000Z");
const LATER = new Date("2026-12-19T11:00:00.000Z");

let counter = 0;
/** Ids y `authId` únicos por llamada: la base real se comparte entre tests. */
function newProfile(overrides: Partial<NewProfile> = {}): NewProfile {
  counter += 1;
  const n = String(counter).padStart(12, "0");
  return {
    id: `00000000-0000-7000-8000-${n}`,
    authId: `auth-${randomSuffix()}-${n}`,
    name: "Ana",
    username: `ana.${randomSuffix()}${n}`,
    preferences: defaultPreferences(),
    createdAt: NOW,
    ...overrides,
  };
}
const randomSuffix = () => Math.random().toString(36).slice(2, 8);

/** Batería que debe pasar todo adaptador de ProfileRepository. */
export function profileRepositoryContract(name: string, makeSubject: () => Promise<Subject>): void {
  describe(`ProfileRepository (${name})`, () => {
    const subjects: Subject[] = [];
    const create = async () => {
      const s = await makeSubject();
      subjects.push(s);
      return s;
    };
    afterEach(async () => {
      await Promise.all(subjects.splice(0).map((s) => s.cleanup()));
    });

    it("inserts a profile with the defaults and finds it by authId and username", async () => {
      const { repo } = await create();
      const input = newProfile();
      const created = await repo.insertIfAbsent(input);
      expect(created).toMatchObject({
        id: input.id,
        authId: input.authId,
        name: "Ana",
        username: input.username,
        city: null,
        bio: null,
        language: "es",
        currency: "EUR",
        onboardingCompletedAt: null,
        deletedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      });
      expect(created?.preferences).toEqual(defaultPreferences());
      expect(await repo.findByAuthId(input.authId)).toEqual(created);
      expect(await repo.findByUsername(input.username)).toEqual(created);
      expect(await repo.findById(input.id)).toEqual(created);
    });

    it("returns null when nothing matches", async () => {
      const { repo } = await create();
      expect(await repo.findByAuthId("auth-nobody")).toBeNull();
      expect(await repo.findByUsername("nobody.at.all")).toBeNull();
      expect(await repo.findById(crypto.randomUUID())).toBeNull();
    });

    it("finds by username without distinguishing case", async () => {
      const { repo } = await create();
      const input = newProfile();
      await repo.insertIfAbsent(input);
      expect((await repo.findByUsername(input.username.toUpperCase()))?.id).toBe(input.id);
    });

    it("does not insert twice for the same authId", async () => {
      const { repo } = await create();
      const first = newProfile();
      expect(await repo.insertIfAbsent(first)).not.toBeNull();
      const again = newProfile({ authId: first.authId });
      expect(await repo.insertIfAbsent(again)).toBeNull();
      expect((await repo.findByAuthId(first.authId))?.id).toBe(first.id);
    });

    it("does not insert a username that exists in another case", async () => {
      const { repo } = await create();
      const first = newProfile();
      await repo.insertIfAbsent(first);
      const clash = newProfile({ username: first.username.toUpperCase() });
      expect(await repo.insertIfAbsent(clash)).toBeNull();
      expect(await repo.findByAuthId(clash.authId)).toBeNull();
    });

    it("creates exactly one profile out of concurrent inserts for the same authId", async () => {
      const { repo } = await create();
      const authId = `auth-race-${randomSuffix()}`;
      const results = await Promise.all(
        Array.from({ length: 5 }, () => repo.insertIfAbsent(newProfile({ authId }))),
      );
      expect(results.filter((r) => r !== null)).toHaveLength(1);
    });

    it("keeps deleted profiles visible and reserves their username", async () => {
      const subject = await create();
      const input = newProfile();
      await subject.repo.insertIfAbsent(input);
      await subject.markDeleted(input.id, LATER);
      expect((await subject.repo.findByAuthId(input.authId))?.deletedAt).toEqual(LATER);
      expect(await subject.repo.insertIfAbsent(newProfile({ authId: input.authId }))).toBeNull();
      expect(
        await subject.repo.insertIfAbsent(newProfile({ username: input.username })),
      ).toBeNull();
    });

    it("updates the given fields, bumps updatedAt and leaves the rest", async () => {
      const { repo } = await create();
      const input = newProfile();
      await repo.insertIfAbsent(input);
      const preferences = { ...defaultPreferences(), interests: ["playa"] };
      const result = await repo.update(
        input.id,
        {
          name: "Ana María",
          bio: "Viajera",
          city: "Sevilla",
          language: "en",
          currency: "USD",
          preferences,
          onboardingCompletedAt: LATER,
        },
        LATER,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toMatchObject({
        id: input.id,
        authId: input.authId,
        username: input.username,
        name: "Ana María",
        bio: "Viajera",
        city: "Sevilla",
        language: "en",
        currency: "USD",
        onboardingCompletedAt: LATER,
        createdAt: NOW,
        updatedAt: LATER,
      });
      expect(result.value.preferences).toEqual(preferences);
      expect(await repo.findByAuthId(input.authId)).toEqual(result.value);
    });

    it("can set bio and city back to null", async () => {
      const { repo } = await create();
      const input = newProfile();
      await repo.insertIfAbsent(input);
      await repo.update(input.id, { bio: "x", city: "y" }, LATER);
      const result = await repo.update(input.id, { bio: null, city: null }, LATER);
      expect(result.ok && result.value).toMatchObject({ bio: null, city: null });
    });

    it("rejects a username taken by someone else, in any case", async () => {
      const { repo } = await create();
      const a = newProfile();
      const b = newProfile();
      await repo.insertIfAbsent(a);
      await repo.insertIfAbsent(b);
      const result = await repo.update(b.id, { username: a.username.toUpperCase() }, LATER);
      expect(result).toEqual({ ok: false, error: "username_taken" });
      expect((await repo.findByAuthId(b.authId))?.username).toBe(b.username);
    });

    it("lets a person change the case of their own username", async () => {
      const { repo } = await create();
      const a = newProfile({ username: `mixed.${randomSuffix()}` });
      await repo.insertIfAbsent(a);
      const result = await repo.update(a.id, { username: a.username.toUpperCase() }, LATER);
      expect(result.ok).toBe(true);
    });

    it("answers not_found when the profile does not exist", async () => {
      const { repo } = await create();
      const result = await repo.update(
        "00000000-0000-7000-8000-ffffffffffff",
        { name: "X" },
        LATER,
      );
      expect(result).toEqual({ ok: false, error: "not_found" });
    });

    describe("anonymize", () => {
      it("blanks the personal fields, marks it deleted and keeps the authId", async () => {
        const { repo } = await create();
        const input = newProfile();
        await repo.insertIfAbsent(input);
        await repo.update(
          input.id,
          {
            bio: "Viajera",
            city: "Sevilla",
            language: "en",
            preferences: { ...defaultPreferences(), interests: ["playa"], budgetPerTrip: 500 },
          },
          NOW,
        );
        const result = await repo.anonymize(input.id, LATER);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value).toMatchObject({
          id: input.id,
          authId: input.authId,
          name: "Usuario eliminado",
          username: `eliminado-${input.id}`,
          city: null,
          bio: null,
          deletedAt: LATER,
          updatedAt: LATER,
          createdAt: NOW,
        });
        expect(result.value.preferences).toEqual(defaultPreferences());
        expect(await repo.findByAuthId(input.authId)).toEqual(result.value);
        expect((await repo.findByUsername(`eliminado-${input.id}`))?.id).toBe(input.id);
      });

      it("frees the previous username and never collides between anonymized profiles", async () => {
        const { repo } = await create();
        const a = newProfile();
        const b = newProfile();
        await repo.insertIfAbsent(a);
        await repo.insertIfAbsent(b);
        expect((await repo.anonymize(a.id, LATER)).ok).toBe(true);
        expect((await repo.anonymize(b.id, LATER)).ok).toBe(true);
        expect(await repo.findByUsername(a.username)).toBeNull();
        expect(await repo.insertIfAbsent(newProfile({ username: a.username }))).not.toBeNull();
      });

      it("answers not_found for a missing or already deleted profile", async () => {
        const { repo } = await create();
        expect(await repo.anonymize("00000000-0000-7000-8000-ffffffffffff", LATER)).toEqual({
          ok: false,
          error: "not_found",
        });
        const input = newProfile();
        await repo.insertIfAbsent(input);
        await repo.anonymize(input.id, LATER);
        expect(await repo.anonymize(input.id, NOW)).toEqual({ ok: false, error: "not_found" });
        expect((await repo.findByAuthId(input.authId))?.deletedAt).toEqual(LATER);
      });
    });
  });
}

import { afterEach, describe, expect, it } from "vitest";
import type { SettingsRepository } from "./settings-repository.js";

type Subject = {
  repo: SettingsRepository;
  setMinAppVersion(v: string | null): Promise<void>;
  cleanup(): Promise<void>;
};

/** Batería que debe pasar todo adaptador de SettingsRepository. */
export function settingsRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`SettingsRepository (${name})`, () => {
    const subjects: Subject[] = [];
    const create = async () => {
      const s = await makeSubject();
      subjects.push(s);
      return s;
    };
    afterEach(async () => {
      await Promise.all(subjects.splice(0).map((s) => s.cleanup()));
    });

    it("devuelve null si no hay valor", async () => {
      const { repo } = await create();
      expect(await repo.getMinAppVersion()).toBeNull();
    });

    it("devuelve el valor guardado", async () => {
      const subject = await create();
      await subject.setMinAppVersion("1.2.3");
      expect(await subject.repo.getMinAppVersion()).toBe("1.2.3");
    });
  });
}

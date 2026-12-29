import { afterEach, describe, expect, it } from "vitest";
import type { PendingDeletions } from "../../../platform/file-storage.js";

type Subject = { pending: PendingDeletions; cleanup(): Promise<void> };

/** Prefijo de las claves de la batería: la base real se comparte y solo se borra esto. */
export const TEST_KEY_PREFIX = "test-pending/";

/** La misma batería para cada implementación de `PendingDeletions`. */
export function describePendingDeletionsContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`PendingDeletions contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.pending;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    const mine = (keys: string[]) => keys.filter((key) => key.startsWith(TEST_KEY_PREFIX));

    it("apunta claves y las da, las más antiguas primero", async () => {
      const pending = await make();
      await pending.add(`${TEST_KEY_PREFIX}a`);
      await pending.add(`${TEST_KEY_PREFIX}b`);
      expect(mine(await pending.take(1000))).toEqual([
        `${TEST_KEY_PREFIX}a`,
        `${TEST_KEY_PREFIX}b`,
      ]);
    });

    it("apuntar dos veces la misma clave la deja una sola vez", async () => {
      const pending = await make();
      await pending.add(`${TEST_KEY_PREFIX}a`);
      await pending.add(`${TEST_KEY_PREFIX}a`);
      expect(mine(await pending.take(1000))).toEqual([`${TEST_KEY_PREFIX}a`]);
    });

    it("quita una clave (y quitar una que no está no falla)", async () => {
      const pending = await make();
      await pending.add(`${TEST_KEY_PREFIX}a`);
      await pending.remove(`${TEST_KEY_PREFIX}a`);
      await pending.remove(`${TEST_KEY_PREFIX}a`);
      expect(mine(await pending.take(1000))).toEqual([]);
    });

    it("da como mucho `limit` claves", async () => {
      const pending = await make();
      for (const letter of ["a", "b", "c"]) await pending.add(`${TEST_KEY_PREFIX}${letter}`);
      expect((await pending.take(2)).length).toBeLessThanOrEqual(2);
    });
  });
}

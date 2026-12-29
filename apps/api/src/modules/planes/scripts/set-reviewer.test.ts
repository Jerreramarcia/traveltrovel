import { describe, expect, it } from "vitest";
import { InMemoryPlanRepository } from "../infrastructure/in-memory-plan-repository.js";
import { setReviewer, type ProfileDirectory } from "./set-reviewer.js";

const PROFILE = "00000000-0000-7000-8d05-0000000000a1";

function setup(
  known: Record<string, { profileId: string; emailVerified: boolean }> = {
    "ana@example.test": { profileId: PROFILE, emailVerified: true },
    "sin@example.test": { profileId: PROFILE, emailVerified: false },
  },
) {
  const plans = new InMemoryPlanRepository();
  const profiles: ProfileDirectory = {
    findAccountByEmail: (email) => Promise.resolve(known[email.trim().toLowerCase()] ?? null),
  };
  return { plans, deps: { plans, profiles } };
}

describe("setReviewer", () => {
  it("añade la cuenta a los revisores, también si ya lo era", async () => {
    const { plans, deps } = setup();
    expect(await plans.isReviewer(PROFILE)).toBe(false);
    await setReviewer(deps, "ana@example.test", true);
    expect(await plans.isReviewer(PROFILE)).toBe(true);
    await setReviewer(deps, "ana@example.test", true);
    expect(await plans.isReviewer(PROFILE)).toBe(true);
  });

  it("la quita con on = false, y quitarla de nuevo no falla", async () => {
    const { plans, deps } = setup();
    await setReviewer(deps, "ana@example.test", true);
    await setReviewer(deps, "ana@example.test", false);
    expect(await plans.isReviewer(PROFILE)).toBe(false);
    await expect(setReviewer(deps, "ana@example.test", false)).resolves.toBeUndefined();
  });

  it("no distingue mayúsculas ni espacios en el correo", async () => {
    const { plans, deps } = setup();
    await setReviewer(deps, "  Ana@Example.test ", true);
    expect(await plans.isReviewer(PROFILE)).toBe(true);
  });

  it("con un correo que no existe falla con un mensaje claro y no cambia nada", async () => {
    const { plans, deps } = setup();
    await expect(setReviewer(deps, "nadie@example.test", true)).rejects.toThrow(
      /No hay ninguna cuenta con el correo nadie@example\.test/,
    );
    expect(await plans.isReviewer(PROFILE)).toBe(false);
  });

  it("con un correo sin verificar no da la cuenta revisora, pero sí deja quitarla", async () => {
    const { plans, deps } = setup();
    await expect(setReviewer(deps, "sin@example.test", true)).rejects.toThrow(/no está verificado/);
    expect(await plans.isReviewer(PROFILE)).toBe(false);
    await plans.addReviewer(PROFILE);
    await setReviewer(deps, "sin@example.test", false);
    expect(await plans.isReviewer(PROFILE)).toBe(false);
  });

  it("con un correo vacío falla", async () => {
    const { deps } = setup();
    await expect(setReviewer(deps, "   ", true)).rejects.toThrow(/correo/);
  });
});

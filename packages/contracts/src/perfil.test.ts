import { describe, expect, it } from "vitest";
import { DataExportSchema, ProfilePatchSchema, PublicProfileSchema } from "./perfil.js";

describe("ProfilePatchSchema", () => {
  it("only allows marking onboarding as completed", () => {
    expect(ProfilePatchSchema.safeParse({ onboardingCompleted: true }).success).toBe(true);
    expect(ProfilePatchSchema.safeParse({ onboardingCompleted: false }).success).toBe(false);
    expect(ProfilePatchSchema.safeParse({ city: null }).success).toBe(true);
  });
});

describe("username input", () => {
  it("lowercases and trims before validating, but still validates", () => {
    expect(ProfilePatchSchema.parse({ username: "  Juanma " }).username).toBe("juanma");
    for (const username of ["ju", "yo", "juan ma", "juán"]) {
      expect(ProfilePatchSchema.safeParse({ username }).success).toBe(false);
    }
  });
});

describe("ProfilePatchSchema preferences", () => {
  it("does not fill defaults for keys that were not sent", () => {
    expect(ProfilePatchSchema.parse({ preferences: { interests: ["playa"] } }).preferences).toEqual(
      {
        interests: ["playa"],
      },
    );
    expect(
      ProfilePatchSchema.parse({ preferences: { privacy: { publicProfile: false } } }).preferences,
    ).toEqual({ privacy: { publicProfile: false } });
  });
});

describe("PublicProfileSchema", () => {
  it("requires non-negative integer counters", () => {
    const base = { username: "juanma", name: "Juanma", bio: null, city: null };
    const ok = { ...base, counters: { plans: 0, travelers: 0, trips: 0 } };
    expect(PublicProfileSchema.safeParse(ok).success).toBe(true);
    expect(PublicProfileSchema.safeParse(base).success).toBe(false);
    expect(
      PublicProfileSchema.safeParse({ ...base, counters: { plans: -1, travelers: 0, trips: 0 } })
        .success,
    ).toBe(false);
  });
});

describe("DataExportSchema", () => {
  it("has the shape the export builds", () => {
    expect(Object.keys(DataExportSchema.shape).sort()).toEqual([
      "acceptances",
      "account",
      "cartera",
      "gastos",
      "generatedAt",
      "grupo",
      "guardados",
      "medios",
      "notificaciones",
      "planes",
      "preferences",
      "profile",
      "viajes",
    ]);
  });
});

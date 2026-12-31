import { describe, expect, it } from "vitest";
import {
  CreatorPageSchema,
  DataExportSchema,
  getCreatorRoute,
  getPublicProfileRoute,
  ProfilePatchSchema,
} from "./perfil.js";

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

describe("CreatorPageSchema", () => {
  const page = {
    profileId: "1f14e45f-ceea-4e67-a1b4-0d7b7f0c3a13",
    name: "Zoe",
    initial: "Z",
    username: null,
    city: null,
    bio: null,
    counters: { plans: 1, travelers: 4 },
    rating: { average: null, count: 0 },
    verifiedTrips: null,
    places: { countries: 1, cities: 1 },
    plans: [],
    lists: [],
    hiddenByMe: false,
  };

  it("accepts the page of a creator without a public profile", () => {
    expect(CreatorPageSchema.parse(page)).toEqual(page);
  });

  it("requires non-negative counters and at least one verified trip when it is not null", () => {
    expect(
      CreatorPageSchema.safeParse({ ...page, counters: { plans: -1, travelers: 0 } }).success,
    ).toBe(false);
    expect(CreatorPageSchema.safeParse({ ...page, verifiedTrips: 0 }).success).toBe(false);
    expect(CreatorPageSchema.safeParse({ ...page, verifiedTrips: 2 }).success).toBe(true);
    expect(CreatorPageSchema.safeParse({ ...page, rating: { average: 6, count: 1 } }).success).toBe(
      false,
    );
  });

  it("both routes answer a CreatorPage without requiring a session", () => {
    for (const route of [getPublicProfileRoute, getCreatorRoute]) {
      expect("security" in route).toBe(false);
      expect(route.responses[200].content["application/json"].schema).toBe(CreatorPageSchema);
      expect(Object.keys(route.responses)).toContain("404");
    }
    expect(getCreatorRoute.path).toBe("/v1/creadores/{profileId}");
  });
});

describe("DataExportSchema", () => {
  it("has the shape the export builds", () => {
    expect(Object.keys(DataExportSchema.shape).sort()).toEqual([
      "acceptances",
      "account",
      "cartera",
      "comunidad",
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

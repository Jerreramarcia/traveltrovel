import { describe, expect, it } from "vitest";
import {
  createSavedListRoute,
  ERROR_CODES,
  getPublicListRoute,
  ListInputSchema,
  listSavedPlansRoute,
  PublicListSchema,
  PublicListSummarySchema,
  SavedListSchema,
  savePlaceRoute,
  updateSavedListRoute,
} from "./index.js";

const tripId = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";

describe("guardados", () => {
  it("a group list needs a trip and a private one cannot have it", () => {
    expect(
      ListInputSchema.safeParse({ name: "Comer", visibility: "trip", tripId: null }).success,
    ).toBe(false);
    expect(ListInputSchema.safeParse({ name: "Comer", visibility: "trip", tripId }).success).toBe(
      true,
    );
    expect(
      ListInputSchema.safeParse({ name: "Comer", visibility: "private", tripId: null }).success,
    ).toBe(true);
    expect(
      ListInputSchema.safeParse({ name: "Comer", visibility: "private", tripId }).success,
    ).toBe(false);
  });
  it("caps the list name at 60", () => {
    const list = { visibility: "private", tripId: null } as const;
    expect(ListInputSchema.safeParse({ ...list, name: "x".repeat(61) }).success).toBe(false);
    expect(ListInputSchema.safeParse({ ...list, name: " " }).success).toBe(false);
  });
  it("routes need a session and document 404", () => {
    expect(listSavedPlansRoute.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(savePlaceRoute.responses)).toEqual(expect.arrayContaining(["201", "404"]));
  });
});

describe("listas públicas (fase 6b)", () => {
  const planId = "0f14e45f-ceea-4e67-a1b4-0d7b7f0c3a12";
  const profileId = "1f14e45f-ceea-4e67-a1b4-0d7b7f0c3a13";
  const card = {
    id: planId,
    title: "Lisboa en 3 días",
    city: "Lisboa",
    country: "PT",
    days: 3,
    stops: 5,
    categories: ["cultura"],
    author: { kind: "profile", name: "Zoe", profileLink: { username: "zoe", profileId } },
    uses: 2,
    cover: null,
    featured: false,
    verified: false,
    rating: { average: null, count: 0 },
  };
  const place = {
    id: tripId,
    name: "Miradouro da Graça",
    kind: "mirador",
    neighborhood: "Graça",
    lat: 38.7167,
    lng: -9.1303,
    planId,
    planTitle: "Lisboa en 3 días",
  };

  it("a list says whether moderation retired it (it can no longer be public)", () => {
    const list = {
      id: planId,
      name: "Lisboa",
      visibility: "private",
      tripId: null,
      mine: true,
      itemCount: 0,
      items: [],
    };
    expect(SavedListSchema.safeParse(list).success).toBe(false);
    expect(SavedListSchema.safeParse({ ...list, moderated: true }).success).toBe(true);
  });

  it("a public list has no trip", () => {
    expect(
      ListInputSchema.safeParse({ name: "Lisboa", visibility: "public", tripId: null }).success,
    ).toBe(true);
    expect(
      ListInputSchema.safeParse({ name: "Lisboa", visibility: "public", tripId }).success,
    ).toBe(false);
  });

  it("the public list carries a cover with its plan, the owner and plans or places", () => {
    const list = {
      id: tripId,
      name: "Lisboa",
      cover: {
        planId,
        id: tripId,
        kind: "photo",
        stopId: null,
        width: 1200,
        height: 800,
        durationSeconds: null,
        position: 0,
      },
      owner: { name: "Zoe", profileLink: { username: "zoe", profileId } },
      items: [
        { type: "plan", plan: card },
        { type: "place", place },
      ],
    };
    expect(PublicListSchema.parse(list)).toEqual(list);
    expect(PublicListSchema.safeParse({ ...list, cover: null }).success).toBe(true);
    expect(
      PublicListSchema.safeParse({ ...list, items: [{ type: "place", place: card }] }).success,
    ).toBe(false);
    expect(
      PublicListSchema.safeParse({
        ...list,
        items: [{ type: "place", place: { ...place, planId: null, planTitle: null } }],
      }).success,
    ).toBe(true);
    expect(
      PublicListSummarySchema.safeParse({ id: tripId, name: "Lisboa", cover: null, itemCount: 2 })
        .success,
    ).toBe(true);
  });

  it("the public list needs no session; going public without a public profile is a 409", () => {
    expect("security" in getPublicListRoute).toBe(false);
    expect(getPublicListRoute.path).toBe("/v1/listas/{listId}");
    expect(Object.keys(getPublicListRoute.responses)).toEqual(
      expect.arrayContaining(["200", "404"]),
    );
    expect(Object.keys(createSavedListRoute.responses)).toContain("409");
    expect(Object.keys(updateSavedListRoute.responses)).toContain("409");
    expect(ERROR_CODES).toContain("PROFILE_NOT_PUBLIC");
  });
});

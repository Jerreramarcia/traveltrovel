import { describe, expect, it } from "vitest";
import { ListInputSchema, listSavedPlansRoute, savePlaceRoute } from "./index.js";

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

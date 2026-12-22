import { describe, expect, it } from "vitest";
import { can } from "./access.js";

describe("can", () => {
  it("lets a viewer read only", () => {
    expect(can("viewer", "read")).toBe(true);
    expect(can("viewer", "editPlan")).toBe(false);
    expect(can("viewer", "manage")).toBe(false);
  });

  it("lets a traveler read and edit the plan but not manage", () => {
    expect(can("traveler", "read")).toBe(true);
    expect(can("traveler", "editPlan")).toBe(true);
    expect(can("traveler", "manage")).toBe(false);
  });

  it("lets an organizer do everything", () => {
    expect(can("organizer", "read")).toBe(true);
    expect(can("organizer", "editPlan")).toBe(true);
    expect(can("organizer", "manage")).toBe(true);
  });
});

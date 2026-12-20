import { describe, expect, it } from "vitest";
import type { Trip } from "../domain/trip.js";
import { canAccessTrip } from "./access.js";

const trip = { ownerProfileId: "owner" } as Trip;

describe("canAccessTrip", () => {
  it("allows the owner only", () => {
    expect(canAccessTrip(trip, "owner")).toBe(true);
    expect(canAccessTrip(trip, "someone-else")).toBe(false);
  });
});

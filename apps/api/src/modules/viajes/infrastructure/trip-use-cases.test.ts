import { describe, expect, it } from "vitest";
import { createEventBus } from "../../../platform/events.js";
import { LocalTimeZoneLookup } from "../../lugares/index.js";
import type { Trip } from "../domain/trip.js";
import { InMemoryTripRepository } from "./in-memory-trip-repository.js";
import { FakeTripMembership } from "../testing/fake-trip-membership.js";
import { listTrips } from "../application/trip-use-cases.js";

const NOW = new Date("2026-09-01T10:00:00.000Z");

function trip(id: string, startDate: string): Trip {
  return {
    id,
    ownerProfileId: "ana",
    name: `Viaje ${id}`,
    destination: { name: "Kioto", address: null, lat: 35, lng: 135, source: "search", ref: null },
    timeZone: "Asia/Tokyo",
    currency: "EUR",
    startDate,
    endDate: startDate,
    archivedAt: null,
    sourcePlan: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe("listTrips", () => {
  it("asks the membership once for all the roles and never per trip", async () => {
    const repo = new InMemoryTripRepository();
    const membership = new FakeTripMembership();
    const calls = { rolesOf: 0, roleOf: 0 };
    const spy = Object.create(membership) as FakeTripMembership;
    spy.rolesOf = (profileId) => {
      calls.rolesOf += 1;
      return membership.rolesOf(profileId);
    };
    spy.roleOf = (tripId, profileId) => {
      calls.roleOf += 1;
      return membership.roleOf(tripId, profileId);
    };
    for (const [id, start] of [
      ["t1", "2026-10-01"],
      ["t2", "2026-11-01"],
      ["t3", "2026-12-01"],
    ] as const) {
      await repo.insert(trip(id, start));
      membership.set(id, "ana", id === "t2" ? "viewer" : "organizer");
    }
    await repo.insert(trip("t4", "2026-12-05"));
    membership.set("t4", "otra", "organizer");

    const deps = {
      repo,
      membership: spy,
      expenses: { hasActivity: () => Promise.resolve(false) },
      events: createEventBus(),
      timeZones: new LocalTimeZoneLookup(),
      now: () => NOW,
    };
    const list = await listTrips(deps, "ana");

    expect(list.map((o) => [o.trip.id, o.role])).toEqual([
      ["t1", "organizer"],
      ["t2", "viewer"],
      ["t3", "organizer"],
    ]);
    expect(calls).toEqual({ rolesOf: 1, roleOf: 0 });
  });
});

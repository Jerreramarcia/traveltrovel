import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "../../../platform/events.js";
import { LocalTimeZoneLookup, StraightLineEstimator } from "../../lugares/index.js";
import type { Trip } from "../domain/trip.js";
import { InMemoryTripRepository } from "./in-memory-trip-repository.js";
import { FakeTripMembership } from "../testing/fake-trip-membership.js";
import {
  addStopsFromPlan,
  createTripFromPlan,
  type NewStopFromPlan,
} from "../application/plan-use-cases.js";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const ANA = "ana";
const PLAN = { planId: "11111111-1111-7111-8111-111111111111", title: "Lisboa", authorName: "Zoe" };

function setup(days: number) {
  const repo = new InMemoryTripRepository();
  const membership = new FakeTripMembership();
  const events: unknown[] = [];
  const bus = createEventBus();
  bus.subscribe("viajes.TripPlanChanged", (e) => {
    events.push(e);
    return Promise.resolve();
  });
  const deps = {
    repo,
    membership,
    expenses: { hasActivity: () => Promise.resolve(false) },
    events: bus,
    timeZones: new LocalTimeZoneLookup(),
    estimator: new StraightLineEstimator(),
    now: () => NOW,
  };
  const trip: Trip = {
    id: "trip-1",
    ownerProfileId: ANA,
    name: "Viaje",
    destination: {
      name: "Lisboa",
      address: null,
      lat: 38.7,
      lng: -9.1,
      source: "search",
      ref: null,
    },
    timeZone: "Europe/Lisbon",
    currency: "EUR",
    startDate: "2027-03-10",
    endDate: `2027-03-${String(9 + days)}`,
    archivedAt: null,
    sourcePlan: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  return { repo, membership, deps, trip, events };
}

const stop = (n: number): NewStopFromPlan => ({
  place: {
    name: `Parada ${String(n)}`,
    address: "Alfama",
    lat: 38.7 + n / 100,
    lng: -9.1,
    source: "search",
    ref: null,
  },
  startTime: "10:00",
  durationMinutes: 60,
  notes: `Qué hacer ${String(n)}`,
  travelNote: n === 1 ? "Metro hasta Baixa" : null,
  sourcePlan: {
    planId: PLAN.planId,
    version: 3,
    stopId: `00000000-0000-7000-8000-00000000000${String(n)}`,
  },
});

const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => (e instanceof DomainError ? `${String(e.status)} ${e.code}` : String(e)),
  );

describe("addStopsFromPlan", () => {
  it("desde el día 2 de 5 pone los 4 días en 2..5, detrás de lo que había, y recuerda el plan", async () => {
    const { repo, membership, deps, trip, events } = setup(5);
    await repo.insert(trip);
    membership.set(trip.id, ANA, "organizer");
    await repo.replaceDayStops(
      trip.id,
      [2],
      [
        {
          id: "old",
          tripId: trip.id,
          dayNumber: 2,
          position: 0,
          place: { name: "Antes", address: null, lat: 38.7, lng: -9.1, source: "map", ref: null },
          startTime: null,
          durationMinutes: null,
          estimatedCost: null,
          notes: null,
          travelFromPrevious: null,
          travelNote: null,
          sourcePlan: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    );
    await addStopsFromPlan(
      deps,
      ANA,
      trip.id,
      2,
      [{ stops: [stop(1), stop(2)] }, { stops: [stop(3)] }, { stops: [] }, { stops: [stop(4)] }],
      PLAN,
    );
    const stops = await repo.getStops(trip.id);
    expect(stops.map((s) => [s.dayNumber, s.position, s.place.name])).toEqual([
      [2, 0, "Antes"],
      [2, 1, "Parada 1"],
      [2, 2, "Parada 2"],
      [3, 0, "Parada 3"],
      [5, 0, "Parada 4"],
    ]);
    expect(stops[1]).toMatchObject({
      startTime: "10:00",
      durationMinutes: 60,
      notes: "Qué hacer 1",
      sourcePlan: { planId: PLAN.planId, version: 3 },
    });
    expect(stops[2]?.travelFromPrevious).not.toBeNull();
    expect(stops[0]?.sourcePlan).toBeNull();
    expect((await repo.findById(trip.id))?.sourcePlan).toEqual(PLAN);
    expect(events).toHaveLength(1);
  });

  it("un plan de 4 días en un viaje de 3, o desde el día 3 de 5, da 422 PLAN_DOES_NOT_FIT y no crea nada", async () => {
    for (const [tripDays, startDay] of [
      [3, 1],
      [5, 3],
    ] as const) {
      const { repo, membership, deps, trip } = setup(tripDays);
      await repo.insert(trip);
      membership.set(trip.id, ANA, "organizer");
      const four = [1, 2, 3, 4].map((n) => ({ stops: [stop(n)] }));
      expect(await code(addStopsFromPlan(deps, ANA, trip.id, startDay, four, PLAN))).toBe(
        "422 PLAN_DOES_NOT_FIT",
      );
      expect(await repo.getStops(trip.id)).toEqual([]);
      expect((await repo.findById(trip.id))?.sourcePlan).toBeNull();
    }
  });

  it("un viewer o spender da 403 y quien no es miembro, 404", async () => {
    const { repo, membership, deps, trip } = setup(5);
    await repo.insert(trip);
    membership.set(trip.id, "viewer", "viewer");
    membership.set(trip.id, "spender", "spender");
    membership.set(trip.id, "traveler", "traveler");
    const days = [{ stops: [stop(1)] }];
    expect(await code(addStopsFromPlan(deps, "viewer", trip.id, 1, days))).toBe("403 FORBIDDEN");
    expect(await code(addStopsFromPlan(deps, "spender", trip.id, 1, days))).toBe("403 FORBIDDEN");
    expect(await code(addStopsFromPlan(deps, "nadie", trip.id, 1, days))).toBe("404 NOT_FOUND");
    expect(await code(addStopsFromPlan(deps, "traveler", trip.id, 1, days))).toBeNull();
  });
});

describe("createTripFromPlan", () => {
  it("crea el viaje con los días del plan, sus paradas y el organizador", async () => {
    const { repo, membership, deps } = setup(1);
    const { tripId } = await createTripFromPlan(deps, ANA, {
      name: "Lisboa",
      destination: {
        name: "Lisboa",
        address: null,
        lat: 38.7,
        lng: -9.1,
        source: "search",
        ref: null,
      },
      timeZone: "Europe/Lisbon",
      currency: "EUR",
      startDate: "2027-05-01",
      days: [{ stops: [stop(1), stop(2)] }, { stops: [stop(3)] }, { stops: [] }],
      plan: PLAN,
    });
    const trip = await repo.findById(tripId);
    expect(trip).toMatchObject({
      startDate: "2027-05-01",
      endDate: "2027-05-03",
      timeZone: "Europe/Lisbon",
      sourcePlan: PLAN,
    });
    expect((await repo.getStops(tripId)).map((s) => [s.dayNumber, s.place.name])).toEqual([
      [1, "Parada 1"],
      [1, "Parada 2"],
      [2, "Parada 3"],
    ]);
    expect(await membership.roleOf(tripId, ANA)).toBe("organizer");
    // Ids v7 con el reloj del caso de uso, como el resto de ids nuevos de la API.
    const v7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const stamp = NOW.getTime().toString(16).padStart(12, "0");
    for (const id of [tripId, ...(await repo.getStops(tripId)).map((s) => s.id)]) {
      expect(id).toMatch(v7);
      expect(id.replace("-", "").slice(0, 12)).toBe(stamp);
    }
  });
});

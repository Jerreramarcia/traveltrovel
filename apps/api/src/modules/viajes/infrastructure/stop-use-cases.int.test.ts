import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";
import { createEventBus } from "../../../platform/events.js";
import { LocalTimeZoneLookup, StraightLineEstimator } from "../../lugares/index.js";
import { DrizzleTripRepository } from "./drizzle-trip-repository.js";
import { trips } from "./schema.js";
import type { Stop } from "../domain/trip.js";
import { addStop, deleteStop, moveStopTo, updateStop } from "../application/stop-use-cases.js";
import { FakeTripMembership } from "../testing/fake-trip-membership.js";
import { TEST_ID_PREFIX } from "../application/trip-repository.contract.js";
import { createTrip, updateTrip } from "../application/trip-use-cases.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const conn = createDb(databaseUrl);
// Cada conexión es de un solo cliente: la concurrencia real necesita una segunda.
const conn2 = createDb(databaseUrl);
const repo = new DrizzleTripRepository(conn.db);
const NOW = new Date("2026-09-01T10:00:00.000Z");
const deps = {
  repo,
  membership: new FakeTripMembership(),
  expenses: { hasActivity: () => Promise.resolve(false) },
  events: createEventBus(),
  timeZones: new LocalTimeZoneLookup(),
  estimator: new StraightLineEstimator(),
  now: () => NOW,
};

const deps2 = { ...deps, repo: new DrizzleTripRepository(conn2.db) };

// Ids con el prefijo de pruebas: la base se comparte y solo se borra esto (las paradas caen en cascada).
const id = (n: number) => `${TEST_ID_PREFIX}${String(1000 + n).padStart(12, "0")}`;
const OWNER = id(1);

const place = (name: string, lat: number) => ({
  name,
  address: null,
  lat,
  lng: 135.0,
  source: "map" as const,
  ref: null,
});
const KYOTO = { ...place("Kioto", 35.0116), source: "search" as const };
const INPUT = {
  name: "Japón",
  destination: KYOTO,
  startDate: "2026-10-14",
  endDate: "2026-10-17",
  currency: "EUR",
} as const;

afterAll(async () => {
  try {
    await conn.db.delete(trips).where(sql`${trips.id}::text like ${`${TEST_ID_PREFIX}%`}`);
  } finally {
    await conn.close();
    await conn2.close();
  }
});

const label = (stops: Stop[], dayNumber: number) =>
  stops
    .filter((s) => s.dayNumber === dayNumber)
    .map((s) => `${s.place.name}${s.startTime ? ` ${s.startTime}` : ""}@${String(s.position)}`);

describe("stop use cases on Postgres", () => {
  it("adds, reorders within a day and across days, and persists renumbered travel", async () => {
    const tripId = id(10);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    const add = (name: string, lat: number, day: number, startTime: string | null = null) =>
      addStop(deps, OWNER, tripId, { place: place(name, lat), dayNumber: day, startTime });
    await add("A", 35.0, 1, "09:00");
    await add("B", 35.01, 1, "11:00");
    await add("C", 35.02, 1);
    const withD = await add("D", 35.03, 1, "17:00");
    await add("E", 35.05, 2, "08:00");
    expect(label(withD.stops, 1)).toEqual(["A 09:00@0", "B 11:00@1", "C@2", "D 17:00@3"]);

    const [a, b, c, d] = withD.stops.slice(0, 4) as [Stop, Stop, Stop, Stop];
    // Intercambia dos paradas de sitio: choca con la unicidad si no se renumera bien.
    expect(
      label((await moveStopTo(deps, OWNER, tripId, b.id, { dayNumber: 1, index: 2 })).stops, 1),
    ).toEqual(["A 09:00@0", "C@1", "B 11:00@2", "D 17:00@3"]);
    const moved = await moveStopTo(deps, OWNER, tripId, d.id, { dayNumber: 2, index: 0 });
    expect(label(moved.stops, 2)).toEqual(["D@0", "E 08:00@1"]);
    expect(label(moved.stops, 1)).toEqual(["A 09:00@0", "C@1", "B 11:00@2"]);

    const stored = await repo.getStops(tripId);
    expect(stored.find((s) => s.id === a.id)?.travelFromPrevious).toBeNull();
    const travel = stored.find((s) => s.id === c.id)?.travelFromPrevious;
    expect(travel).toMatchObject({ mode: "walk", estimator: "straight-line" });
    expect(Number.isInteger(travel?.distanceMeters)).toBe(true);

    const edited = await updateStop(deps, OWNER, tripId, c.id, { startTime: "10:00" });
    expect(label(edited.stops, 1)).toEqual(["A 09:00@0", "C 10:00@1", "B 11:00@2"]);
    const after = await deleteStop(deps, OWNER, tripId, a.id);
    expect(label(after.stops, 1)).toEqual(["C 10:00@0", "B 11:00@1"]);
  });

  it("refuses a day beyond the trip, and stops being added keep the trip from shrinking", async () => {
    const tripId = id(20);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    await expect(
      addStop(deps, OWNER, tripId, { place: place("X", 35.0), dayNumber: 5 }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST", status: 400 });
    await addStop(deps, OWNER, tripId, { place: place("Y", 35.0), dayNumber: 4 });
    await expect(updateTrip(deps, OWNER, tripId, { endDate: "2026-10-16" })).rejects.toMatchObject({
      code: "TRIP_DAYS_HAVE_STOPS",
    });
  });

  it("treats a repeated stop id as a retry and refuses one from another trip", async () => {
    const tripId = id(30);
    const otherId = id(31);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    await createTrip(deps, OWNER, { ...INPUT, id: otherId });
    const stopId = id(32);
    const input = { id: stopId, place: place("A", 35.0), dayNumber: 1 };
    await addStop(deps, OWNER, tripId, input);
    const again = await addStop(deps, OWNER, tripId, input);
    expect(again.stops).toHaveLength(1);
    await expect(addStop(deps, OWNER, otherId, input)).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
    expect(await repo.getStops(otherId)).toEqual([]);
  });

  it("serialises writes on one trip: shortening against adding on the dropped day never orphans a stop", async () => {
    for (const round of [0, 1, 2, 3, 4]) {
      const tripId = id(40 + round);
      await createTrip(deps, OWNER, { ...INPUT, id: tripId });
      const outcomes = await Promise.allSettled([
        updateTrip(deps, OWNER, tripId, { endDate: "2026-10-16" }),
        addStop(deps2, OWNER, tripId, { place: place("X", 35.0), dayNumber: 4 }),
      ]);
      const [shorten, added] = outcomes;
      const stops = await repo.getStops(tripId);
      const trip = await repo.findById(tripId);
      expect(trip).not.toBeNull();
      const days =
        Math.round(
          (Date.parse(trip?.endDate ?? "") - Date.parse(trip?.startDate ?? "")) / 86400000,
        ) + 1;
      expect(stops.every((s) => s.dayNumber <= days)).toBe(true);
      if (shorten.status === "fulfilled") {
        expect(added).toMatchObject({ status: "rejected", reason: { code: "INVALID_REQUEST" } });
      } else {
        expect(shorten.reason).toMatchObject({ code: "TRIP_DAYS_HAVE_STOPS" });
        expect(added.status).toBe("fulfilled");
      }
    }
  });

  it("makes a stop write wait for a transaction that holds the trip, then sees its result", async () => {
    const tripId = id(50);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    let locked: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    const shortening = repo.withTransaction(async (tx) => {
      const trip = await tx.findByIdForUpdate(tripId);
      if (!trip) throw new Error("trip missing");
      locked();
      await new Promise((resolve) => setTimeout(resolve, 400));
      await tx.update({ ...trip, endDate: "2026-10-16" });
    });
    await holding;
    // Sin bloqueo esta escritura leería 4 días, guardaría el día 4 y dejaría la parada huérfana.
    const adding = addStop(deps2, OWNER, tripId, { place: place("X", 35.0), dayNumber: 4 });
    await expect(adding).rejects.toMatchObject({ code: "INVALID_REQUEST", status: 400 });
    await shortening;
    expect(await repo.getStops(tripId)).toEqual([]);
  });

  it("serialises two concurrent moves on the same day: both succeed", async () => {
    const tripId = id(60);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    let trip = await addStop(deps, OWNER, tripId, { place: place("A", 35.0), dayNumber: 1 });
    for (const [name, lat] of [
      ["B", 35.01],
      ["C", 35.02],
      ["D", 35.03],
    ] as const) {
      trip = await addStop(deps, OWNER, tripId, { place: place(name, lat), dayNumber: 1 });
    }
    const [a, , , d] = trip.stops as [Stop, Stop, Stop, Stop];
    const results = await Promise.allSettled([
      moveStopTo(deps, OWNER, tripId, d.id, { dayNumber: 1, index: 0 }),
      moveStopTo(deps2, OWNER, tripId, a.id, { dayNumber: 1, index: 3 }),
    ]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    const stored = await repo.getStops(tripId);
    expect(stored.map((s) => s.position)).toEqual([0, 1, 2, 3]);
    expect(new Set(stored.map((s) => s.id)).size).toBe(4);
  });
});

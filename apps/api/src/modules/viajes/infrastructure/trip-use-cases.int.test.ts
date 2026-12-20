import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DomainError } from "@app/shared";
import { createDb } from "../../../platform/db.js";
import { LocalTimeZoneLookup } from "../../lugares/index.js";
import { DrizzleTripRepository } from "./drizzle-trip-repository.js";
import { trips } from "./schema.js";
import type { Stop } from "../domain/trip.js";
import { createTrip, deleteTrip, getTrip, updateTrip } from "../application/trip-use-cases.js";
import { TEST_ID_PREFIX } from "../application/trip-repository.contract.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const conn = createDb(databaseUrl);
const repo = new DrizzleTripRepository(conn.db);
const NOW = new Date("2026-09-01T10:00:00.000Z");
const deps = { repo, timeZones: new LocalTimeZoneLookup(), now: () => NOW };

// Ids con el prefijo de pruebas: la base se comparte y solo se borra esto.
const id = (n: number) => `${TEST_ID_PREFIX}${String(900 + n).padStart(12, "0")}`;
const OWNER = id(1);
const OTHER = id(2);

const KYOTO = {
  name: "Kioto",
  address: null,
  lat: 35.0116,
  lng: 135.7681,
  source: "search",
  ref: null,
} as const;
const INPUT = { name: "Japón", destination: KYOTO, startDate: "2026-10-14", endDate: "2026-10-17" };

afterAll(async () => {
  try {
    await conn.db.delete(trips).where(sql`${trips.id}::text like ${`${TEST_ID_PREFIX}%`}`);
  } finally {
    await conn.close();
  }
});

describe("trip use cases on Postgres", () => {
  it("creates, repeats the id idempotently and refuses another owner's id", async () => {
    const tripId = id(10);
    const first = await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    expect(first).toMatchObject({ created: true, status: "upcoming" });
    expect(first.trip.timeZone).toBe("Asia/Tokyo");
    expect((await createTrip(deps, OWNER, { ...INPUT, id: tripId })).created).toBe(false);
    await expect(createTrip(deps, OTHER, { ...INPUT, id: tripId })).rejects.toMatchObject({
      code: "ID_CONFLICT",
    });
  });

  it("refuses to shorten over a day with stops, and moves without touching them", async () => {
    const tripId = id(20);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    const stop: Stop = {
      id: id(21),
      tripId,
      dayNumber: 4,
      position: 0,
      place: { ...KYOTO, name: "Fushimi Inari", source: "map" },
      startTime: null,
      durationMinutes: null,
      estimatedCost: null,
      notes: null,
      travelFromPrevious: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    await repo.replaceDayStops(tripId, [4], [stop]);

    const refused = await updateTrip(deps, OWNER, tripId, { endDate: "2026-10-15" }).catch(
      (e: unknown) => e,
    );
    expect(refused).toBeInstanceOf(DomainError);
    expect(refused).toMatchObject({ code: "TRIP_DAYS_HAVE_STOPS", details: { days: [4] } });
    expect((await getTrip(deps, OWNER, tripId)).trip.endDate).toBe("2026-10-17");

    const moved = await updateTrip(deps, OWNER, tripId, {
      startDate: "2026-10-20",
      endDate: "2026-10-23",
    });
    expect(moved.stops.map((s) => [s.id, s.dayNumber])).toEqual([[stop.id, 4]]);
  });

  it("answers NOT_FOUND for another owner's trip and deletes the stops with the trip", async () => {
    const tripId = id(30);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    await expect(getTrip(deps, OTHER, tripId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await deleteTrip(deps, OWNER, tripId);
    expect(await repo.findById(tripId)).toBeNull();
  });
});

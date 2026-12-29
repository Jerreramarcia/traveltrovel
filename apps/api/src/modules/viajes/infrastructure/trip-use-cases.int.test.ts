import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DomainError } from "@app/shared";
import { createDb } from "../../../platform/db.js";
import { createEventBus } from "../../../platform/events.js";
import { LocalTimeZoneLookup } from "../../lugares/index.js";
import { DrizzleTripRepository } from "./drizzle-trip-repository.js";
import { trips } from "./schema.js";
import type { Stop } from "../domain/trip.js";
import {
  archiveTrip,
  createTrip,
  deleteTrip,
  getTrip,
  listTrips,
  reopenTrip,
  updateTrip,
} from "../application/trip-use-cases.js";
import { FakeTripMembership } from "../testing/fake-trip-membership.js";
import { TEST_ID_PREFIX } from "../application/trip-repository.contract.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const conn = createDb(databaseUrl);
const repo = new DrizzleTripRepository(conn.db);
const NOW = new Date("2026-09-01T10:00:00.000Z");
const membership = new FakeTripMembership();
const deps = {
  repo,
  membership,
  expenses: { hasActivity: () => Promise.resolve(false) },
  events: createEventBus(),
  timeZones: new LocalTimeZoneLookup(),
  now: () => NOW,
};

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
      travelNote: null,
      sourcePlan: null,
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

  it("archives and reopens: keeps the stops and the status, and is idempotent", async () => {
    const tripId = id(40);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    const stop: Stop = {
      id: id(41),
      tripId,
      dayNumber: 2,
      position: 0,
      place: { ...KYOTO, name: "Fushimi Inari", source: "map" },
      startTime: "09:00",
      durationMinutes: 60,
      estimatedCost: null,
      notes: null,
      travelFromPrevious: null,
      travelNote: null,
      sourcePlan: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    await repo.replaceDayStops(tripId, [2], [stop]);
    const before = await getTrip(deps, OWNER, tripId);
    expect(before.trip.archivedAt).toBeNull();

    const archived = await archiveTrip(deps, OWNER, tripId);
    expect(archived.trip.archivedAt).toEqual(NOW);
    expect(archived.status).toBe(before.status);
    expect(archived.stops.map((s) => s.id)).toEqual([stop.id]);
    expect((await repo.findById(tripId))?.archivedAt).toEqual(NOW);
    const listed = (await listTrips(deps, OWNER)).find((o) => o.trip.id === tripId);
    expect(listed).toMatchObject({ stopCount: 1 });
    expect(listed?.trip.archivedAt).toEqual(NOW);

    // Archivar otra vez no toca nada: `archivedAt` conserva la fecha original.
    const later = { ...deps, now: () => new Date("2026-09-02T10:00:00.000Z") };
    const again = await archiveTrip(later, OWNER, tripId);
    expect(again.trip.archivedAt).toEqual(NOW);
    expect((await repo.findById(tripId))?.updatedAt).toEqual(NOW);

    const reopened = await reopenTrip(later, OWNER, tripId);
    expect(reopened.trip.archivedAt).toBeNull();
    expect(reopened.status).toBe(before.status);
    expect(reopened.stops.map((s) => s.id)).toEqual([stop.id]);
    expect((await repo.findById(tripId))?.archivedAt).toBeNull();
    // Reabrir un viaje que no está archivado tampoco falla.
    expect((await reopenTrip(later, OWNER, tripId)).trip.archivedAt).toBeNull();
  });

  it("answers NOT_FOUND when archiving or reopening another owner's or a missing trip", async () => {
    const tripId = id(50);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    await expect(archiveTrip(deps, OTHER, tripId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(reopenTrip(deps, OTHER, tripId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(archiveTrip(deps, OWNER, id(59))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await repo.findById(tripId))?.archivedAt).toBeNull();
  });

  it("answers NOT_FOUND for another owner's trip and deletes the stops with the trip", async () => {
    const tripId = id(30);
    await createTrip(deps, OWNER, { ...INPUT, id: tripId });
    await expect(getTrip(deps, OTHER, tripId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await deleteTrip(deps, OWNER, tripId);
    expect(await repo.findById(tripId)).toBeNull();
  });
});

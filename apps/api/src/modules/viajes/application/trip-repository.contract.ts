import { afterEach, describe, expect, it } from "vitest";
import type { Stop, Trip } from "../domain/trip.js";
import type { TripRepository } from "./trip-repository.js";

type Subject = {
  repo: TripRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");
const LATER = new Date("2026-12-20T11:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8000-";

let counter = 0;
/** Ids únicos por llamada: la base real se comparte entre tests. */
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: nextId(),
    ownerProfileId: nextId(),
    name: "Tokio",
    destination: {
      name: "Tokio",
      address: "Japón",
      lat: 35.6762,
      lng: 139.6503,
      source: "search",
      ref: "osm:relation:1543125",
    },
    timeZone: "Asia/Tokyo",
    currency: "EUR",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
    archivedAt: null,
    sourcePlan: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function newStop(
  tripId: string,
  dayNumber: number,
  position: number,
  overrides: Partial<Stop> = {},
): Stop {
  return {
    id: nextId(),
    tripId,
    dayNumber,
    position,
    place: {
      name: `Sitio ${String(dayNumber)}.${String(position)}`,
      address: null,
      lat: 35.71 + position / 1000,
      lng: 139.8,
      source: "map",
      ref: null,
    },
    startTime: null,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    travelNote: null,
    sourcePlan: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const dayOf = (stops: Stop[], day: number) => stops.filter((s) => s.dayNumber === day);

/** Batería que debe pasar todo adaptador de TripRepository. */
export function describeTripRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`TripRepository (${name})`, () => {
    const subjects: Subject[] = [];
    const create = async () => {
      const s = await makeSubject();
      subjects.push(s);
      return s;
    };
    afterEach(async () => {
      await Promise.all(subjects.splice(0).map((s) => s.cleanup()));
    });

    it("inserts a trip with destination and time zone and reads it back", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      expect(await repo.findById(trip.id)).toEqual(trip);
    });

    it("keeps the plan a trip and its stops come from, and updates it", async () => {
      const { repo } = await create();
      const plan = { planId: nextId(), title: "Lisboa a mi aire", authorName: "Ana" };
      const trip = newTrip({ sourcePlan: plan });
      await repo.insert(trip);
      const stop = newStop(trip.id, 1, 0, {
        sourcePlan: { planId: plan.planId, version: 2, stopId: nextId() },
      });
      await repo.replaceDayStops(trip.id, [1], [stop]);
      expect((await repo.findById(trip.id))?.sourcePlan).toEqual(plan);
      expect(await repo.getStops(trip.id)).toEqual([stop]);
      await repo.update({ ...trip, sourcePlan: null });
      expect((await repo.findById(trip.id))?.sourcePlan).toBeNull();
    });

    it("anonymizes the author of the plans given and no other", async () => {
      const { repo } = await create();
      const gone = nextId();
      const a = newTrip({ sourcePlan: { planId: gone, title: "T", authorName: "Ana" } });
      const b = newTrip({ sourcePlan: { planId: nextId(), title: "U", authorName: "Bea" } });
      await repo.insert(a);
      await repo.insert(b);
      await repo.anonymizeSourcePlanAuthor([gone], "Anónimo");
      expect((await repo.findById(a.id))?.sourcePlan).toEqual({
        planId: gone,
        title: "T",
        authorName: "Anónimo",
      });
      expect((await repo.findById(b.id))?.sourcePlan?.authorName).toBe("Bea");
      await repo.anonymizeSourcePlanAuthor([], "Nadie");
    });

    it("returns null for a trip that does not exist", async () => {
      const { repo } = await create();
      expect(await repo.findById(nextId())).toBeNull();
    });

    it("keeps a null destination address and ref", async () => {
      const { repo } = await create();
      const trip = newTrip({
        destination: {
          name: "Pin",
          address: null,
          lat: -33.5,
          lng: 151.2,
          source: "map",
          ref: null,
        },
      });
      await repo.insert(trip);
      expect((await repo.findById(trip.id))?.destination).toEqual(trip.destination);
    });

    it("lists the trips with those ids, by start date, skipping unknown ids", async () => {
      const { repo } = await create();
      const late = newTrip({ startDate: "2026-12-01", endDate: "2026-12-03" });
      const early = newTrip({ startDate: "2026-02-01", endDate: "2026-02-03" });
      const left = newTrip();
      await repo.insert(late);
      await repo.insert(early);
      await repo.insert(left);
      expect((await repo.listByIds([late.id, nextId(), early.id])).map((t) => t.id)).toEqual([
        early.id,
        late.id,
      ]);
      expect(await repo.listByIds([])).toEqual([]);
    });

    it("lists the trips that end between two dates, both included, by end date", async () => {
      const { repo } = await create();
      // Fechas de 2031: la base real se comparte y así no se cruzan con las de otros tests.
      const before = newTrip({ startDate: "2031-03-01", endDate: "2031-03-09" });
      const first = newTrip({ startDate: "2031-03-05", endDate: "2031-03-10", archivedAt: NOW });
      const last = newTrip({ startDate: "2031-03-12", endDate: "2031-03-18" });
      const after = newTrip({ startDate: "2031-03-15", endDate: "2031-03-19" });
      for (const t of [last, after, before, first]) await repo.insert(t);
      const mine = new Set([before.id, first.id, last.id, after.id]);
      const found = (await repo.listEndingBetween("2031-03-10", "2031-03-18")).filter((t) =>
        mine.has(t.id),
      );
      expect(found).toEqual([first, last]);
    });

    it("updates every field of a trip, including archivedAt", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const changed: Trip = {
        ...trip,
        name: "Kioto",
        startDate: "2026-10-15",
        endDate: "2026-10-16",
        archivedAt: LATER,
        updatedAt: LATER,
      };
      expect(await repo.update(changed)).toBe(true);
      expect(await repo.findById(trip.id)).toEqual(changed);
      expect(await repo.update(newTrip())).toBe(false);
    });

    it("replaces the stops of days 1 and 2 and leaves day 3 untouched", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const day3 = [newStop(trip.id, 3, 0), newStop(trip.id, 3, 1)];
      await repo.replaceDayStops(
        trip.id,
        [1, 2, 3],
        [newStop(trip.id, 1, 0), newStop(trip.id, 2, 0), ...day3],
      );

      const fresh = [
        newStop(trip.id, 1, 0),
        newStop(trip.id, 1, 1),
        newStop(trip.id, 1, 2),
        newStop(trip.id, 2, 0),
      ];
      await repo.replaceDayStops(trip.id, [1, 2], fresh);

      const stops = await repo.getStops(trip.id);
      expect(stops.map((s) => s.id)).toEqual([...fresh, ...day3].map((s) => s.id));
      expect(dayOf(stops, 1).map((s) => s.position)).toEqual([0, 1, 2]);
      expect(dayOf(stops, 2).map((s) => s.position)).toEqual([0]);
      expect(dayOf(stops, 3)).toEqual(day3);
    });

    it("moves a stop from one day to another in a single replace", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const a = newStop(trip.id, 1, 0);
      const b = newStop(trip.id, 1, 1);
      const c = newStop(trip.id, 2, 0);
      await repo.replaceDayStops(trip.id, [1, 2], [a, b, c]);
      await repo.replaceDayStops(
        trip.id,
        [1, 2],
        [
          { ...a, position: 0 },
          { ...c, dayNumber: 1, position: 1 },
          { ...b, dayNumber: 2, position: 0 },
        ],
      );
      const stops = await repo.getStops(trip.id);
      expect(stops.map((s) => [s.id, s.dayNumber, s.position])).toEqual([
        [a.id, 1, 0],
        [c.id, 1, 1],
        [b.id, 2, 0],
      ]);
    });

    it("can empty a day", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      await repo.replaceDayStops(trip.id, [1], [newStop(trip.id, 1, 0)]);
      await repo.replaceDayStops(trip.id, [1], []);
      expect(await repo.getStops(trip.id)).toEqual([]);
    });

    it("stores every stop field, with a JPY cost, time and travel estimate", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const stop = newStop(trip.id, 1, 0, {
        place: {
          name: "Templo Senso-ji",
          address: "Asakusa",
          lat: 35.7148,
          lng: 139.7967,
          source: "link",
          ref: "osm:way:1",
        },
        startTime: "09:30",
        durationMinutes: 90,
        estimatedCost: { amountMinor: 3500, currency: "JPY" },
        notes: "Ir temprano",
        travelFromPrevious: {
          distanceMeters: 1200,
          minutes: 17,
          mode: "walk",
          estimator: "straight-line-v1",
        },
      });
      await repo.replaceDayStops(trip.id, [1], [stop]);
      expect(await repo.getStops(trip.id)).toEqual([stop]);
    });

    it("stores the largest allowed cost", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const stop = newStop(trip.id, 1, 0, {
        estimatedCost: { amountMinor: 100_000_000, currency: "EUR" },
      });
      await repo.replaceDayStops(trip.id, [1], [stop]);
      expect((await repo.getStops(trip.id))[0]?.estimatedCost).toEqual(stop.estimatedCost);
    });

    it("findByIdForUpdate reads like findById, inside and outside a transaction", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      expect(await repo.findByIdForUpdate(trip.id)).toEqual(trip);
      expect(await repo.findByIdForUpdate(nextId())).toBeNull();
      await repo.withTransaction(async (tx) => {
        expect(await tx.findByIdForUpdate(trip.id)).toEqual(trip);
      });
    });

    it("tells whether a stop id exists in any trip", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const stop = newStop(trip.id, 1, 0);
      expect(await repo.stopExists(stop.id)).toBe(false);
      await repo.replaceDayStops(trip.id, [1], [stop]);
      expect(await repo.stopExists(stop.id)).toBe(true);
      await repo.replaceDayStops(trip.id, [1], []);
      expect(await repo.stopExists(stop.id)).toBe(false);
    });

    it("rejects a stop of another trip or day, and changes nothing", async () => {
      const { repo } = await create();
      const trip = newTrip();
      const other = newTrip();
      await repo.insert(trip);
      await repo.insert(other);
      const kept = newStop(trip.id, 1, 0);
      await repo.replaceDayStops(trip.id, [1], [kept]);
      await expect(repo.replaceDayStops(trip.id, [1], [newStop(other.id, 1, 0)])).rejects.toThrow();
      await expect(repo.replaceDayStops(trip.id, [1], [newStop(trip.id, 2, 0)])).rejects.toThrow();
      expect(await repo.getStops(trip.id)).toEqual([kept]);
    });

    it("rolls back replaceDayStops when it fails halfway", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      const kept = newStop(trip.id, 1, 0);
      await repo.replaceDayStops(trip.id, [1], [kept]);
      // Dos paradas en la misma posición del mismo día: viola la unicidad.
      await expect(
        repo.replaceDayStops(trip.id, [1], [newStop(trip.id, 1, 0), newStop(trip.id, 1, 0)]),
      ).rejects.toThrow();
      expect(await repo.getStops(trip.id)).toEqual([kept]);
    });

    it("listIdsByOwner returns the ids of that creator's trips, archived too", async () => {
      const { repo } = await create();
      const owner = nextId();
      const a = newTrip({ ownerProfileId: owner });
      const b = newTrip({ ownerProfileId: owner, archivedAt: new Date() });
      await repo.insert(a);
      await repo.insert(b);
      await repo.insert(newTrip());
      expect((await repo.listIdsByOwner(owner)).sort()).toEqual([a.id, b.id].sort());
      expect(await repo.listIdsByOwner(nextId())).toEqual([]);
    });

    it("deletes a trip together with its stops", async () => {
      const { repo } = await create();
      const trip = newTrip();
      await repo.insert(trip);
      await repo.replaceDayStops(trip.id, [1], [newStop(trip.id, 1, 0)]);
      expect(await repo.delete(trip.id)).toBe(true);
      expect(await repo.findById(trip.id)).toBeNull();
      expect(await repo.getStops(trip.id)).toEqual([]);
      expect(await repo.delete(trip.id)).toBe(false);
    });

    describe("withTransaction", () => {
      it("commits what fn did and returns its value", async () => {
        const { repo } = await create();
        const trip = newTrip();
        const result = await repo.withTransaction(async (tx) => {
          await tx.insert(trip);
          await tx.replaceDayStops(trip.id, [1], [newStop(trip.id, 1, 0)]);
          return "done";
        });
        expect(result).toBe("done");
        expect(await repo.findById(trip.id)).toEqual(trip);
        expect(await repo.getStops(trip.id)).toHaveLength(1);
      });

      it("leaves nothing behind when fn throws", async () => {
        const { repo } = await create();
        const existing = newTrip();
        await repo.insert(existing);
        const trip = newTrip();
        await expect(
          repo.withTransaction(async (tx) => {
            await tx.insert(trip);
            await tx.delete(existing.id);
            throw new Error("boom");
          }),
        ).rejects.toThrow("boom");
        expect(await repo.findById(trip.id)).toBeNull();
        expect(await repo.findById(existing.id)).toEqual(existing);
      });
    });
  });
}

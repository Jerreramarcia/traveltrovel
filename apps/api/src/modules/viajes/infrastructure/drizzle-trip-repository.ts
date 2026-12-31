import { and, asc, between, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Currency } from "@app/shared";
import type { TripRepository } from "../application/trip-repository.js";
import type { Stop, Trip } from "../domain/trip.js";
import { stops, trips } from "./schema.js";

type TripRow = typeof trips.$inferSelect;
type StopRow = typeof stops.$inferSelect;

/** La base o una transacción de ella: comparten la API (dentro de una, `transaction` abre un savepoint). */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// Las columnas son `text`: los valores válidos los garantiza la capa de aplicación.
type PlaceSource = Trip["destination"]["source"];

const toTrip = (row: TripRow): Trip => ({
  id: row.id,
  ownerProfileId: row.ownerProfileId,
  name: row.name,
  destination: {
    name: row.destinationName,
    address: row.destinationAddress,
    lat: row.destinationLat,
    lng: row.destinationLng,
    source: row.destinationSource as PlaceSource,
    ref: row.destinationRef,
  },
  timeZone: row.timeZone,
  currency: row.currency as Currency,
  startDate: row.startDate,
  endDate: row.endDate,
  archivedAt: row.archivedAt,
  sourcePlan:
    row.sourcePlanId === null || row.sourcePlanTitle === null || row.sourcePlanAuthor === null
      ? null
      : {
          planId: row.sourcePlanId,
          title: row.sourcePlanTitle,
          authorName: row.sourcePlanAuthor,
        },
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const fromTrip = (trip: Trip): typeof trips.$inferInsert => ({
  id: trip.id,
  ownerProfileId: trip.ownerProfileId,
  name: trip.name,
  destinationName: trip.destination.name,
  destinationAddress: trip.destination.address,
  destinationLat: trip.destination.lat,
  destinationLng: trip.destination.lng,
  destinationSource: trip.destination.source,
  destinationRef: trip.destination.ref,
  timeZone: trip.timeZone,
  currency: trip.currency,
  startDate: trip.startDate,
  endDate: trip.endDate,
  archivedAt: trip.archivedAt,
  sourcePlanId: trip.sourcePlan?.planId ?? null,
  sourcePlanTitle: trip.sourcePlan?.title ?? null,
  sourcePlanAuthor: trip.sourcePlan?.authorName ?? null,
  createdAt: trip.createdAt,
  updatedAt: trip.updatedAt,
});

/** `time` llega como `HH:mm:ss`: el dominio usa `HH:mm`. */
const toHourMinute = (time: string): string => time.slice(0, 5);

const toStop = (row: StopRow): Stop => ({
  id: row.id,
  tripId: row.tripId,
  dayNumber: row.dayNumber,
  position: row.position,
  place: {
    name: row.placeName,
    address: row.placeAddress,
    lat: row.lat,
    lng: row.lng,
    source: row.placeSource as PlaceSource,
    ref: row.placeRef,
  },
  startTime: row.startTime === null ? null : toHourMinute(row.startTime),
  durationMinutes: row.durationMinutes,
  estimatedCost:
    row.estimatedCostMinor === null || row.estimatedCostCurrency === null
      ? null
      : { amountMinor: row.estimatedCostMinor, currency: row.estimatedCostCurrency as Currency },
  notes: row.notes,
  travelNote: row.travelNote,
  travelFromPrevious:
    row.travelDistanceM === null ||
    row.travelMinutes === null ||
    row.travelMode === null ||
    row.travelEstimator === null
      ? null
      : {
          distanceMeters: row.travelDistanceM,
          minutes: row.travelMinutes,
          mode: row.travelMode as "walk",
          estimator: row.travelEstimator,
        },
  sourcePlan:
    row.sourcePlanId === null || row.sourcePlanVersion === null || row.sourcePlanStopId === null
      ? null
      : {
          planId: row.sourcePlanId,
          version: row.sourcePlanVersion,
          stopId: row.sourcePlanStopId,
        },
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const fromStop = (stop: Stop): typeof stops.$inferInsert => ({
  id: stop.id,
  tripId: stop.tripId,
  dayNumber: stop.dayNumber,
  position: stop.position,
  placeName: stop.place.name,
  placeAddress: stop.place.address,
  lat: stop.place.lat,
  lng: stop.place.lng,
  placeSource: stop.place.source,
  placeRef: stop.place.ref,
  startTime: stop.startTime,
  durationMinutes: stop.durationMinutes,
  estimatedCostMinor: stop.estimatedCost?.amountMinor ?? null,
  estimatedCostCurrency: stop.estimatedCost?.currency ?? null,
  notes: stop.notes,
  travelNote: stop.travelNote,
  travelDistanceM: stop.travelFromPrevious?.distanceMeters ?? null,
  travelMinutes: stop.travelFromPrevious?.minutes ?? null,
  travelMode: stop.travelFromPrevious?.mode ?? null,
  travelEstimator: stop.travelFromPrevious?.estimator ?? null,
  sourcePlanId: stop.sourcePlan?.planId ?? null,
  sourcePlanVersion: stop.sourcePlan?.version ?? null,
  sourcePlanStopId: stop.sourcePlan?.stopId ?? null,
  createdAt: stop.createdAt,
  updatedAt: stop.updatedAt,
});

export class DrizzleTripRepository implements TripRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Trip | null> {
    const rows = await this.db.select().from(trips).where(eq(trips.id, id)).limit(1);
    return rows[0] ? toTrip(rows[0]) : null;
  }

  async findByIdForUpdate(id: string): Promise<Trip | null> {
    const rows = await this.db.select().from(trips).where(eq(trips.id, id)).limit(1).for("update");
    return rows[0] ? toTrip(rows[0]) : null;
  }

  async listByIds(ids: string[]): Promise<Trip[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(trips)
      .where(inArray(trips.id, ids))
      .orderBy(asc(trips.startDate), asc(trips.id));
    return rows.map(toTrip);
  }

  async listEndingBetween(from: string, to: string): Promise<Trip[]> {
    const rows = await this.db
      .select()
      .from(trips)
      .where(between(trips.endDate, from, to))
      .orderBy(asc(trips.endDate), asc(trips.id));
    return rows.map(toTrip);
  }

  async insert(trip: Trip): Promise<void> {
    await this.db.insert(trips).values(fromTrip(trip));
  }

  async update(trip: Trip): Promise<boolean> {
    const rows = await this.db
      .update(trips)
      .set(fromTrip(trip))
      .where(eq(trips.id, trip.id))
      .returning({ id: trips.id });
    return rows.length > 0;
  }

  async anonymizeSourcePlanAuthor(planIds: string[], authorName: string): Promise<void> {
    if (planIds.length === 0) return;
    await this.db
      .update(trips)
      .set({ sourcePlanAuthor: authorName })
      .where(inArray(trips.sourcePlanId, planIds));
  }

  async delete(id: string): Promise<boolean> {
    // Las paradas caen por `on delete cascade`.
    const rows = await this.db.delete(trips).where(eq(trips.id, id)).returning({ id: trips.id });
    return rows.length > 0;
  }

  async listIdsByOwner(ownerProfileId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.ownerProfileId, ownerProfileId));
    return rows.map((r) => r.id);
  }

  async getStops(tripId: string): Promise<Stop[]> {
    const rows = await this.db
      .select()
      .from(stops)
      .where(eq(stops.tripId, tripId))
      .orderBy(asc(stops.dayNumber), asc(stops.position));
    return rows.map(toStop);
  }

  async stopExists(stopId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: stops.id })
      .from(stops)
      .where(eq(stops.id, stopId))
      .limit(1);
    return rows.length > 0;
  }

  async replaceDayStops(tripId: string, dayNumbers: number[], input: Stop[]): Promise<void> {
    for (const stop of input) {
      if (stop.tripId !== tripId || !dayNumbers.includes(stop.dayNumber)) {
        throw new Error("Stop outside the replaced trip or days");
      }
    }
    // Dentro de `withTransaction` esto abre un savepoint; fuera, una transacción.
    await this.db.transaction(async (tx) => {
      if (dayNumbers.length > 0) {
        await tx
          .delete(stops)
          .where(and(eq(stops.tripId, tripId), inArray(stops.dayNumber, dayNumbers)));
      }
      if (input.length > 0) await tx.insert(stops).values(input.map(fromStop));
    });
  }

  withTransaction<T>(fn: (repo: TripRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleTripRepository(tx)));
  }
}

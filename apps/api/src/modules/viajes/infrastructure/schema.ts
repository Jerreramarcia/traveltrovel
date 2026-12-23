import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgSchema,
  text,
  time,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const viajes = pgSchema("viajes");

export const trips = viajes.table(
  "trips",
  {
    id: uuid("id").primaryKey(),
    // Sin clave foránea a `perfil`: cada módulo es dueño de sus tablas.
    ownerProfileId: uuid("owner_profile_id").notNull(),
    name: text("name").notNull(),
    destinationName: text("destination_name").notNull(),
    destinationAddress: text("destination_address"),
    destinationLat: doublePrecision("destination_lat").notNull(),
    destinationLng: doublePrecision("destination_lng").notNull(),
    destinationSource: text("destination_source").notNull(),
    destinationRef: text("destination_ref"),
    timeZone: text("time_zone").notNull(),
    currency: text("currency").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trips_owner_profile_id_idx").on(t.ownerProfileId)],
);

/**
 * La restricción única (`trip_id`, `day_number`, `position`) es DEFERRABLE INITIALLY DEFERRED
 * (`stops_trip_day_position_uq`): drizzle-kit no sabe expresarlo, así que está escrita a mano
 * en la migración y no aparece aquí. Así se puede renumerar un día dentro de una transacción
 * sin choques intermedios.
 */
export const stops = viajes.table(
  "stops",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    dayNumber: integer("day_number").notNull(),
    position: integer("position").notNull(),
    placeName: text("place_name").notNull(),
    placeAddress: text("place_address"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    placeSource: text("place_source").notNull(),
    placeRef: text("place_ref"),
    startTime: time("start_time"),
    durationMinutes: integer("duration_minutes"),
    estimatedCostMinor: bigint("estimated_cost_minor", { mode: "number" }),
    estimatedCostCurrency: text("estimated_cost_currency"),
    notes: text("notes"),
    travelDistanceM: integer("travel_distance_m"),
    travelMinutes: integer("travel_minutes"),
    travelMode: text("travel_mode"),
    travelEstimator: text("travel_estimator"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // El coste son dos columnas: o están las dos o ninguna.
    check(
      "stops_estimated_cost_both_or_none",
      sql`(${t.estimatedCostMinor} is null) = (${t.estimatedCostCurrency} is null)`,
    ),
    // El traslado son cuatro columnas: o están las cuatro o ninguna.
    check(
      "stops_travel_all_or_none",
      sql`(${t.travelDistanceM} is null) = (${t.travelMinutes} is null) and (${t.travelMinutes} is null) = (${t.travelMode} is null) and (${t.travelMode} is null) = (${t.travelEstimator} is null)`,
    ),
  ],
);

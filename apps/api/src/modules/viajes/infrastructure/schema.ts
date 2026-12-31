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
    // El último plan usado en el viaje, con su título y su autor tal como eran (sin clave foránea:
    // el plan es de `planes` y puede borrarse). Las tres columnas, o ninguna.
    sourcePlanId: uuid("source_plan_id"),
    sourcePlanTitle: text("source_plan_title"),
    sourcePlanAuthor: text("source_plan_author"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("trips_owner_profile_id_idx").on(t.ownerProfileId),
    // Para el cron de «¿Qué tal fue?»: los viajes que acabaron en los últimos días.
    index("trips_end_date_idx").on(t.endDate),
    check(
      "trips_source_plan_all_or_none",
      sql`(${t.sourcePlanId} is null) = (${t.sourcePlanTitle} is null) and (${t.sourcePlanTitle} is null) = (${t.sourcePlanAuthor} is null)`,
    ),
  ],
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
    // «Cómo llegar a la siguiente», copiado del plan.
    travelNote: text("travel_note"),
    travelDistanceM: integer("travel_distance_m"),
    travelMinutes: integer("travel_minutes"),
    travelMode: text("travel_mode"),
    travelEstimator: text("travel_estimator"),
    // De qué parada de un plan se copió (sin clave foránea: el plan es de `planes`). Las tres, o ninguna.
    sourcePlanId: uuid("source_plan_id"),
    sourcePlanVersion: integer("source_plan_version"),
    sourcePlanStopId: uuid("source_plan_stop_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "stops_source_plan_all_or_none",
      sql`(${t.sourcePlanId} is null) = (${t.sourcePlanVersion} is null) and (${t.sourcePlanVersion} is null) = (${t.sourcePlanStopId} is null)`,
    ),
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

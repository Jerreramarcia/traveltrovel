CREATE SCHEMA "viajes";
--> statement-breakpoint
CREATE TABLE "viajes"."stops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"day_number" integer NOT NULL,
	"position" integer NOT NULL,
	"place_name" text NOT NULL,
	"place_address" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"place_source" text NOT NULL,
	"place_ref" text,
	"start_time" time,
	"duration_minutes" integer,
	"estimated_cost_minor" bigint,
	"estimated_cost_currency" text,
	"notes" text,
	"travel_distance_m" integer,
	"travel_minutes" integer,
	"travel_mode" text,
	"travel_estimator" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stops_estimated_cost_both_or_none" CHECK (("viajes"."stops"."estimated_cost_minor" is null) = ("viajes"."stops"."estimated_cost_currency" is null)),
	CONSTRAINT "stops_travel_all_or_none" CHECK (("viajes"."stops"."travel_distance_m" is null) = ("viajes"."stops"."travel_minutes" is null) and ("viajes"."stops"."travel_minutes" is null) = ("viajes"."stops"."travel_mode" is null) and ("viajes"."stops"."travel_mode" is null) = ("viajes"."stops"."travel_estimator" is null))
);
--> statement-breakpoint
CREATE TABLE "viajes"."trips" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"destination_name" text NOT NULL,
	"destination_address" text,
	"destination_lat" double precision NOT NULL,
	"destination_lng" double precision NOT NULL,
	"destination_source" text NOT NULL,
	"destination_ref" text,
	"time_zone" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "viajes"."stops" ADD CONSTRAINT "stops_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "viajes"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trips_owner_profile_id_idx" ON "viajes"."trips" USING btree ("owner_profile_id");--> statement-breakpoint
-- A mano: drizzle-kit no expresa restricciones diferibles. Se comprueba al confirmar la
-- transacción, así se puede renumerar un día sin choques intermedios.
ALTER TABLE "viajes"."stops" ADD CONSTRAINT "stops_trip_day_position_uq" UNIQUE ("trip_id","day_number","position") DEFERRABLE INITIALLY DEFERRED;

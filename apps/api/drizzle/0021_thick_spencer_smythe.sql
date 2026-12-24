ALTER TABLE "viajes"."stops" ADD COLUMN "source_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "viajes"."stops" ADD COLUMN "source_plan_version" integer;--> statement-breakpoint
ALTER TABLE "viajes"."stops" ADD COLUMN "source_plan_stop_id" uuid;--> statement-breakpoint
ALTER TABLE "viajes"."trips" ADD COLUMN "source_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "viajes"."trips" ADD COLUMN "source_plan_title" text;--> statement-breakpoint
ALTER TABLE "viajes"."trips" ADD COLUMN "source_plan_author" text;--> statement-breakpoint
ALTER TABLE "viajes"."stops" ADD CONSTRAINT "stops_source_plan_all_or_none" CHECK (("viajes"."stops"."source_plan_id" is null) = ("viajes"."stops"."source_plan_version" is null) and ("viajes"."stops"."source_plan_version" is null) = ("viajes"."stops"."source_plan_stop_id" is null));--> statement-breakpoint
ALTER TABLE "viajes"."trips" ADD CONSTRAINT "trips_source_plan_all_or_none" CHECK (("viajes"."trips"."source_plan_id" is null) = ("viajes"."trips"."source_plan_title" is null) and ("viajes"."trips"."source_plan_title" is null) = ("viajes"."trips"."source_plan_author" is null));
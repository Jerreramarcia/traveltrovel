CREATE SCHEMA "medios";
--> statement-breakpoint
CREATE TABLE "medios"."photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"uploaded_by" uuid,
	"day_number" integer,
	"stop_id" uuid,
	"taken_at" timestamp,
	"storage_key" text NOT NULL,
	"thumb_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "photos_trip_taken_at_idx" ON "medios"."photos" USING btree ("trip_id","taken_at");--> statement-breakpoint
CREATE INDEX "photos_uploaded_by_idx" ON "medios"."photos" USING btree ("uploaded_by");
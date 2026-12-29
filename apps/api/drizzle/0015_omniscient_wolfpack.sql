CREATE TABLE "medios"."videos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"uploaded_by" uuid,
	"memory_id" uuid,
	"day_number" integer,
	"stop_id" uuid,
	"taken_at" timestamp,
	"duration_seconds" double precision NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"poster_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "videos_trip_idx" ON "medios"."videos" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "videos_uploaded_by_idx" ON "medios"."videos" USING btree ("uploaded_by");
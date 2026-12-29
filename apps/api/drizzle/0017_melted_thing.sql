CREATE TABLE "medios"."memories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"author_profile_id" uuid,
	"note" text,
	"day_number" integer NOT NULL,
	"stop_id" uuid,
	"visibility" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medios"."plan_media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"stop_id" uuid,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"thumb_or_poster_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"duration_seconds" double precision,
	"size" integer NOT NULL,
	"position" integer NOT NULL,
	"source_media_id" uuid,
	"people" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "medios"."photos" ADD COLUMN "memory_id" uuid;--> statement-breakpoint
CREATE INDEX "memories_trip_idx" ON "medios"."memories" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "memories_author_idx" ON "medios"."memories" USING btree ("author_profile_id");--> statement-breakpoint
CREATE INDEX "plan_media_plan_version_idx" ON "medios"."plan_media" USING btree ("plan_id","version");--> statement-breakpoint
CREATE INDEX "photos_memory_idx" ON "medios"."photos" USING btree ("memory_id");--> statement-breakpoint
CREATE INDEX "videos_memory_idx" ON "medios"."videos" USING btree ("memory_id");
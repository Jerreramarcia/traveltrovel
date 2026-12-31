CREATE TABLE "comunidad"."review_prompts" (
	"trip_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_prompts_trip_id_plan_id_profile_id_pk" PRIMARY KEY("trip_id","plan_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "notificaciones"."notifications" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
CREATE INDEX "review_prompts_profile_idx" ON "comunidad"."review_prompts" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "trips_end_date_idx" ON "viajes"."trips" USING btree ("end_date");
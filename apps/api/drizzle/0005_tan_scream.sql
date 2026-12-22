CREATE SCHEMA "notificaciones";
--> statement-breakpoint
CREATE TABLE "notificaciones"."notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"recipient_profile_id" uuid NOT NULL,
	"type" text NOT NULL,
	"trip_id" uuid,
	"trip_name" text NOT NULL,
	"actor_profile_id" uuid,
	"actor_name" text,
	"role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_idx" ON "notificaciones"."notifications" USING btree ("recipient_profile_id","created_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX "notifications_actor_idx" ON "notificaciones"."notifications" USING btree ("actor_profile_id");
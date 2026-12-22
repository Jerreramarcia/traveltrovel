CREATE SCHEMA "grupo";
--> statement-breakpoint
CREATE TABLE "grupo"."invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"role" text NOT NULL,
	"invitee_name" text,
	"token" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"declined_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "grupo"."participants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"profile_id" uuid,
	"display_name" text NOT NULL,
	"contact" text,
	"role" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_uq" ON "grupo"."invitations" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_one_link_per_trip_uq" ON "grupo"."invitations" USING btree ("trip_id") WHERE "grupo"."invitations"."kind" = 'link' and "grupo"."invitations"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "invitations_trip_id_idx" ON "grupo"."invitations" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "invitations_created_by_idx" ON "grupo"."invitations" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "participants_trip_profile_uq" ON "grupo"."participants" USING btree ("trip_id","profile_id") WHERE "grupo"."participants"."profile_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "participants_one_active_organizer_uq" ON "grupo"."participants" USING btree ("trip_id") WHERE "grupo"."participants"."role" = 'organizer' and "grupo"."participants"."left_at" is null;--> statement-breakpoint
CREATE INDEX "participants_profile_id_idx" ON "grupo"."participants" USING btree ("profile_id");
-- backfill: organizador de cada viaje existente
-- A mano: cada viaje anterior a la fase recibe a su dueño como organizador. Se puede repetir:
-- solo toca los viajes que aún no tienen ningún participante.
INSERT INTO "grupo"."participants" ("id", "trip_id", "profile_id", "display_name", "role", "joined_at")
SELECT gen_random_uuid(), t."id", t."owner_profile_id", COALESCE(p."name", ''), 'organizer', t."created_at"
FROM "viajes"."trips" t
LEFT JOIN "perfil"."profiles" p ON p."id" = t."owner_profile_id"
WHERE NOT EXISTS (SELECT 1 FROM "grupo"."participants" gp WHERE gp."trip_id" = t."id");

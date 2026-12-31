CREATE TABLE "planes"."blocked_media" (
	"plan_id" uuid NOT NULL,
	"source_media_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_media_plan_id_source_media_id_pk" PRIMARY KEY("plan_id","source_media_id")
);
--> statement-breakpoint
ALTER TABLE "medios"."photos" ADD COLUMN "placed_by" text;--> statement-breakpoint
ALTER TABLE "planes"."plan_drafts" ADD COLUMN "badge_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plan_reviews" ADD COLUMN "badge_decision" text;--> statement-breakpoint
ALTER TABLE "planes"."plan_reviews" ADD COLUMN "badge_reason" text;--> statement-breakpoint
ALTER TABLE "planes"."plan_search" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plan_search" ADD COLUMN "rating_avg" numeric(3, 2);--> statement-breakpoint
ALTER TABLE "planes"."plan_search" ADD COLUMN "rating_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plan_search" ADD COLUMN "author_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "planes"."plan_versions" ADD COLUMN "badge_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "rating_avg" numeric(3, 2);--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "rating_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "planes"."plans" ADD COLUMN "removed_reason" text;--> statement-breakpoint
CREATE INDEX "plan_media_source_idx" ON "medios"."plan_media" USING btree ("source_media_id");--> statement-breakpoint
CREATE INDEX "plan_media_blurred_from_idx" ON "medios"."plan_media" USING btree ("blurred_from");--> statement-breakpoint
-- A mano: los planes ya indexados reciben su autor, para que «ocultar creador» los deje fuera de
-- la búsqueda sin esperar a reindexarlos.
UPDATE "planes"."plan_search" AS s SET "author_profile_id" = p."author_profile_id" FROM "planes"."plans" AS p WHERE p."id" = s."plan_id" AND p."author_kind" = 'profile';

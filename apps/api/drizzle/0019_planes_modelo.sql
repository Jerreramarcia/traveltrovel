CREATE SCHEMA "planes";
--> statement-breakpoint
CREATE TABLE "planes"."plan_days" (
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"day" integer NOT NULL,
	"title" text NOT NULL,
	"excursion" jsonb,
	CONSTRAINT "plan_days_plan_id_version_day_pk" PRIMARY KEY("plan_id","version","day")
);
--> statement-breakpoint
CREATE TABLE "planes"."plan_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"decision" text NOT NULL,
	"reasons" jsonb NOT NULL,
	"note" text,
	"reviewer_profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planes"."plan_search" (
	"plan_id" uuid PRIMARY KEY NOT NULL,
	"document" "tsvector" NOT NULL,
	"city_norm" text NOT NULL,
	"categories" text[] NOT NULL,
	"days" integer NOT NULL,
	"featured" boolean NOT NULL,
	"uses" integer NOT NULL,
	"published_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planes"."plan_stops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"day" integer NOT NULL,
	"position" integer NOT NULL,
	"time" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"neighborhood" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"price_level" text NOT NULL,
	"is_hidden_gem" boolean NOT NULL,
	"what_to_do" text NOT NULL,
	"tip" text,
	"travel_to_next" jsonb,
	"sources" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planes"."plan_uses" (
	"plan_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_uses_plan_id_trip_id_pk" PRIMARY KEY("plan_id","trip_id")
);
--> statement-breakpoint
CREATE TABLE "planes"."plan_versions" (
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"state" text NOT NULL,
	"title" text NOT NULL,
	"city" text NOT NULL,
	"country" text NOT NULL,
	"time_zone" text NOT NULL,
	"summary" text NOT NULL,
	"for_whom" text NOT NULL,
	"categories" jsonb NOT NULL,
	"pace" text NOT NULL,
	"best_time" text NOT NULL,
	"budget_per_day_eur" integer,
	"tips" jsonb NOT NULL,
	"checked_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "plan_versions_plan_id_version_pk" PRIMARY KEY("plan_id","version")
);
--> statement-breakpoint
CREATE TABLE "planes"."plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"author_kind" text NOT NULL,
	"author_profile_id" uuid,
	"slug" text,
	"status" text NOT NULL,
	"published_version" integer,
	"current_version" integer NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"source_trip_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planes"."reviewers" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "plan_reviews_plan_idx" ON "planes"."plan_reviews" USING btree ("plan_id","version");--> statement-breakpoint
CREATE INDEX "plan_search_document_idx" ON "planes"."plan_search" USING gin ("document");--> statement-breakpoint
CREATE INDEX "plan_search_city_trgm_idx" ON "planes"."plan_search" USING gin ("city_norm" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "plan_stops_version_idx" ON "planes"."plan_stops" USING btree ("plan_id","version","day","position");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_slug_idx" ON "planes"."plans" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_source_trip_idx" ON "planes"."plans" USING btree ("source_trip_id") WHERE "planes"."plans"."author_kind" = 'profile' and "planes"."plans"."source_trip_id" is not null;--> statement-breakpoint
CREATE INDEX "plans_author_idx" ON "planes"."plans" USING btree ("author_profile_id");--> statement-breakpoint
CREATE INDEX "plans_status_idx" ON "planes"."plans" USING btree ("status");
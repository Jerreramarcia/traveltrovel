CREATE TABLE "planes"."plan_drafts" (
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"step" integer NOT NULL,
	"people_confirmed" boolean NOT NULL,
	"details" jsonb NOT NULL,
	"itinerary" jsonb NOT NULL,
	"selection" jsonb NOT NULL,
	"city" text NOT NULL,
	"country" text NOT NULL,
	"time_zone" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_drafts_plan_id_version_pk" PRIMARY KEY("plan_id","version")
);

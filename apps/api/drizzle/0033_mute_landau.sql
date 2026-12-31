CREATE TABLE "comunidad"."reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reporter_profile_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"plan_id" uuid,
	"reason" text NOT NULL,
	"text" text,
	"status" text DEFAULT 'open' NOT NULL,
	"decided_by" uuid,
	"action" text,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comunidad"."stop_notices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guardados"."lists" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_reporter_target_uq" ON "comunidad"."reports" USING btree ("reporter_profile_id","target_type","target_id");--> statement-breakpoint
CREATE INDEX "reports_status_target_idx" ON "comunidad"."reports" USING btree ("status","target_type","target_id");--> statement-breakpoint
CREATE INDEX "reports_reporter_created_idx" ON "comunidad"."reports" USING btree ("reporter_profile_id","created_at");--> statement-breakpoint
CREATE INDEX "stop_notices_profile_created_idx" ON "comunidad"."stop_notices" USING btree ("profile_id","created_at");--> statement-breakpoint
CREATE INDEX "stop_notices_plan_idx" ON "comunidad"."stop_notices" USING btree ("plan_id");
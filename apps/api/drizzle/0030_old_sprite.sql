CREATE TABLE "comunidad"."review_creations" (
	"profile_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "review_creations_profile_created_idx" ON "comunidad"."review_creations" USING btree ("profile_id","created_at");
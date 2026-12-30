CREATE SCHEMA "comunidad";
--> statement-breakpoint
CREATE TABLE "comunidad"."hidden_creators" (
	"profile_id" uuid NOT NULL,
	"hidden_profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hidden_creators_profile_id_hidden_profile_id_pk" PRIMARY KEY("profile_id","hidden_profile_id")
);
--> statement-breakpoint
CREATE TABLE "comunidad"."review_media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"review_id" uuid,
	"uploader_profile_id" uuid NOT NULL,
	"people" text NOT NULL,
	"main_key" text NOT NULL,
	"preview_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comunidad"."reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"author_profile_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"trip_start_date" date NOT NULL,
	"trip_end_date" date NOT NULL,
	"trip_time_zone" text NOT NULL,
	"plan_version" integer,
	"stars" smallint NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"text" text,
	"status" text DEFAULT 'visible' NOT NULL,
	"deleted_by_author" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "comunidad"."review_media" ADD CONSTRAINT "review_media_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "comunidad"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hidden_creators_hidden_idx" ON "comunidad"."hidden_creators" USING btree ("hidden_profile_id");--> statement-breakpoint
CREATE INDEX "review_media_review_idx" ON "comunidad"."review_media" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "review_media_uploader_idx" ON "comunidad"."review_media" USING btree ("uploader_profile_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_plan_author_uq" ON "comunidad"."reviews" USING btree ("plan_id","author_profile_id");--> statement-breakpoint
CREATE INDEX "reviews_plan_created_idx" ON "comunidad"."reviews" USING btree ("plan_id","created_at","id");--> statement-breakpoint
CREATE INDEX "reviews_author_created_idx" ON "comunidad"."reviews" USING btree ("author_profile_id","created_at");
CREATE SCHEMA "cartera";
--> statement-breakpoint
CREATE TABLE "cartera"."booking_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"booking_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cartera"."bookings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"owner_profile_id" uuid,
	"visibility" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"start_date" date NOT NULL,
	"start_time" text,
	"end_date" date,
	"end_time" text,
	"locator" text,
	"notes" text,
	"price_minor" bigint,
	"price_currency" text,
	"code_text" text,
	"code_format" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cartera"."booking_files" ADD CONSTRAINT "booking_files_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "cartera"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_files_booking_idx" ON "cartera"."booking_files" USING btree ("booking_id","position");--> statement-breakpoint
CREATE INDEX "bookings_trip_start_date_idx" ON "cartera"."bookings" USING btree ("trip_id","start_date");--> statement-breakpoint
CREATE INDEX "bookings_owner_profile_idx" ON "cartera"."bookings" USING btree ("owner_profile_id");--> statement-breakpoint
CREATE INDEX "bookings_created_by_idx" ON "cartera"."bookings" USING btree ("created_by");
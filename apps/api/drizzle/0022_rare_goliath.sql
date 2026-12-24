CREATE SCHEMA "guardados";
--> statement-breakpoint
CREATE TABLE "guardados"."list_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"list_id" uuid NOT NULL,
	"plan_id" uuid,
	"place_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_items_plan_uq" UNIQUE("list_id","plan_id"),
	CONSTRAINT "list_items_place_uq" UNIQUE("list_id","place_id")
);
--> statement-breakpoint
CREATE TABLE "guardados"."lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"visibility" text NOT NULL,
	"trip_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardados"."saved_places" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"plan_title" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"neighborhood" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_places_stop_uq" UNIQUE("profile_id","plan_id","stop_id")
);
--> statement-breakpoint
CREATE TABLE "guardados"."saved_plans" (
	"profile_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_plans_profile_id_plan_id_pk" PRIMARY KEY("profile_id","plan_id")
);
--> statement-breakpoint
ALTER TABLE "guardados"."list_items" ADD CONSTRAINT "list_items_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "guardados"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardados"."list_items" ADD CONSTRAINT "list_items_place_id_saved_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "guardados"."saved_places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_items_place_idx" ON "guardados"."list_items" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "lists_profile_idx" ON "guardados"."lists" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "lists_trip_idx" ON "guardados"."lists" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "saved_plans_plan_idx" ON "guardados"."saved_plans" USING btree ("plan_id");
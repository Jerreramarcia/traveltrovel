CREATE TABLE "gastos"."expense_tombstones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"deleted_by_profile_id" uuid,
	"deleted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gastos"."expenses" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "gastos"."settlements" ADD COLUMN "recorded_at" timestamp with time zone;--> statement-breakpoint
UPDATE "gastos"."settlements" SET "recorded_at" = "created_at";--> statement-breakpoint
ALTER TABLE "gastos"."settlements" ALTER COLUMN "recorded_at" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "expense_tombstones_trip_id_idx" ON "gastos"."expense_tombstones" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "expense_tombstones_deleted_by_idx" ON "gastos"."expense_tombstones" USING btree ("deleted_by_profile_id");
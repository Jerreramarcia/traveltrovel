CREATE SCHEMA "gastos";
--> statement-breakpoint
CREATE TABLE "gastos"."exchange_rates" (
	"date" date PRIMARY KEY NOT NULL,
	"rates" jsonb NOT NULL,
	"published_date" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gastos"."expense_shares" (
	"expense_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"amount_minor" bigint NOT NULL,
	"converted_minor" bigint NOT NULL,
	CONSTRAINT "expense_shares_expense_id_participant_id_pk" PRIMARY KEY("expense_id","participant_id")
);
--> statement-breakpoint
CREATE TABLE "gastos"."expenses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"converted_minor" bigint NOT NULL,
	"converted_currency" text NOT NULL,
	"rate" text,
	"rate_date" date,
	"rate_source" text NOT NULL,
	"spent_at" timestamp with time zone NOT NULL,
	"paid_by" uuid NOT NULL,
	"stop_id" uuid,
	"split_mode" text NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gastos"."receipt_reads" (
	"profile_id" uuid NOT NULL,
	"day" date NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "receipt_reads_profile_id_day_pk" PRIMARY KEY("profile_id","day")
);
--> statement-breakpoint
CREATE TABLE "gastos"."reminders" (
	"trip_id" uuid NOT NULL,
	"debtor_id" uuid NOT NULL,
	"creditor_id" uuid NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "reminders_trip_id_debtor_id_creditor_id_pk" PRIMARY KEY("trip_id","debtor_id","creditor_id")
);
--> statement-breakpoint
CREATE TABLE "gastos"."settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"from_participant_id" uuid NOT NULL,
	"to_participant_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"method" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gastos"."expense_shares" ADD CONSTRAINT "expense_shares_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "gastos"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_shares_participant_idx" ON "gastos"."expense_shares" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "expenses_trip_spent_at_idx" ON "gastos"."expenses" USING btree ("trip_id","spent_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "settlements_trip_id_idx" ON "gastos"."settlements" USING btree ("trip_id");
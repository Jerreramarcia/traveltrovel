CREATE SCHEMA "sistema";
--> statement-breakpoint
CREATE TABLE "sistema"."settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
INSERT INTO sistema.settings (key, value) VALUES ('min_app_version', '0.1.0');

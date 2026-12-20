CREATE SCHEMA "perfil";
--> statement-breakpoint
CREATE TABLE "perfil"."profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"auth_id" text NOT NULL,
	"name" text NOT NULL,
	"username" text NOT NULL,
	"city" text,
	"bio" text,
	"language" text DEFAULT 'es' NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"preferences" jsonb NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_auth_id_unique" UNIQUE("auth_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_username_lower_idx" ON "perfil"."profiles" USING btree (lower("username"));
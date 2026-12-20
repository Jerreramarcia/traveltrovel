CREATE SCHEMA "soporte_legal";
--> statement-breakpoint
CREATE TABLE "soporte_legal"."acceptances" (
	"profile_id" uuid NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptances_profile_id_document_version_pk" PRIMARY KEY("profile_id","document","version")
);

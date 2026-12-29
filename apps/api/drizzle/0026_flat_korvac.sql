CREATE TABLE "planes"."use_requests" (
	"profile_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"response" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "use_requests_profile_id_key_pk" PRIMARY KEY("profile_id","key")
);

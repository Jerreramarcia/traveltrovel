ALTER TABLE "medios"."videos" ALTER COLUMN "storage_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "medios"."videos" ADD COLUMN "ready" boolean DEFAULT false NOT NULL;
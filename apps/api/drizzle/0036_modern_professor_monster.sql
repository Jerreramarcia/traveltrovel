ALTER TABLE "comunidad"."review_media" ADD COLUMN "source_media_id" uuid;--> statement-breakpoint
CREATE INDEX "review_media_source_idx" ON "comunidad"."review_media" USING btree ("source_media_id");
DROP INDEX "comunidad"."reports_reporter_target_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "reports_open_reporter_target_uq" ON "comunidad"."reports" USING btree ("reporter_profile_id","target_type","target_id") WHERE "comunidad"."reports"."status" = 'open';--> statement-breakpoint
CREATE INDEX "review_prompts_plan_idx" ON "comunidad"."review_prompts" USING btree ("plan_id");
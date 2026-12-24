ALTER TABLE "reels"."renders" DROP COLUMN "file_path";--> statement-breakpoint
-- The job queue before renders became their own queue (pg-boss). Nothing reads it any more.
DROP SCHEMA IF EXISTS "pgboss" CASCADE;
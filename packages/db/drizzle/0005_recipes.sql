CREATE TYPE "reels"."privacy" AS ENUM('private', 'unlisted', 'public');--> statement-breakpoint
ALTER TABLE "reels"."posts" ADD COLUMN "privacy" "reels"."privacy";--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "engine_version" text;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "timeline" jsonb;
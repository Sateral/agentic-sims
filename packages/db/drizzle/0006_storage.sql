CREATE TABLE "reels"."storage_usage" (
	"month" text PRIMARY KEY NOT NULL,
	"writes" integer DEFAULT 0 NOT NULL,
	"reads" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels"."posts" ADD COLUMN "upload_ref" text;--> statement-breakpoint
ALTER TABLE "reels"."posts" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "video_key" text;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "thumbnail" "bytea";
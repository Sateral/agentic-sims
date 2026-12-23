CREATE TABLE "reels"."workers" (
	"id" text PRIMARY KEY NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "deleted_at" timestamp with time zone;
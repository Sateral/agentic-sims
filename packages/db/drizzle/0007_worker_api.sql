ALTER TABLE "reels"."renders" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "lease_id" uuid;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD COLUMN "lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reels"."workers" ADD COLUMN "versions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "reels"."renders" ADD CONSTRAINT "renders_leaseId_unique" UNIQUE("lease_id");
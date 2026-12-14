CREATE TABLE "reels"."simulations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"params_schema" jsonb NOT NULL,
	"defaults" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels"."renders" ALTER COLUMN "seed" DROP NOT NULL;
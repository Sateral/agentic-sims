CREATE SCHEMA "reels";
--> statement-breakpoint
CREATE TYPE "reels"."platform" AS ENUM('youtube', 'tiktok', 'instagram');--> statement-breakpoint
CREATE TYPE "reels"."post_status" AS ENUM('queued', 'uploading', 'published', 'failed');--> statement-breakpoint
CREATE TYPE "reels"."render_status" AS ENUM('queued', 'rendering', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "reels"."metric_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"shares" integer DEFAULT 0 NOT NULL,
	"avg_view_seconds" double precision,
	"avg_view_percent" double precision
);
--> statement-breakpoint
CREATE TABLE "reels"."posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"render_id" uuid NOT NULL,
	"platform" "reels"."platform" NOT NULL,
	"status" "reels"."post_status" DEFAULT 'queued' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"remote_id" text,
	"url" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "posts_renderId_platform_unique" UNIQUE("render_id","platform")
);
--> statement-breakpoint
CREATE TABLE "reels"."renders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sim" text NOT NULL,
	"seed" integer NOT NULL,
	"overrides" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"params" jsonb,
	"hook" text,
	"clip" text,
	"status" "reels"."render_status" DEFAULT 'queued' NOT NULL,
	"progress" double precision DEFAULT 0 NOT NULL,
	"frames_done" integer DEFAULT 0 NOT NULL,
	"frames_total" integer,
	"file_path" text,
	"file_bytes" bigint,
	"duration_seconds" double precision,
	"finish_time" double precision,
	"event_counts" jsonb,
	"render_seconds" double precision,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "reels"."metric_snapshots" ADD CONSTRAINT "metric_snapshots_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "reels"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels"."posts" ADD CONSTRAINT "posts_render_id_renders_id_fk" FOREIGN KEY ("render_id") REFERENCES "reels"."renders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "metric_snapshots_post_id_taken_at_index" ON "reels"."metric_snapshots" USING btree ("post_id","taken_at");--> statement-breakpoint
CREATE INDEX "renders_sim_index" ON "reels"."renders" USING btree ("sim");--> statement-breakpoint
CREATE INDEX "renders_created_at_index" ON "reels"."renders" USING btree ("created_at");
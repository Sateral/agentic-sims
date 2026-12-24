import {
  bigint,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const reels = pgSchema("reels");

export const renderStatus = reels.enum("render_status", ["queued", "rendering", "done", "failed"]);
export const platform = reels.enum("platform", ["youtube", "tiktok", "instagram"]);
export const privacy = reels.enum("privacy", ["private", "unlisted", "public"]);
export const postStatus = reels.enum("post_status", ["queued", "uploading", "published", "failed"]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** One video produced from one simulation seed. */
export const renders = reels.table(
  "renders",
  {
    id: uuid().primaryKey().defaultRandom(),
    sim: text().notNull(),
    // Seed, params and hook are the recipe, fixed when the render is queued. Older rows may lack them.
    seed: integer(),
    /** The settings someone chose; `params` holds all of them. */
    overrides: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    params: jsonb().$type<Record<string, unknown>>(),
    hook: text(),
    /** Version of the simulation code the recipe was made with (see core/version). Null before it was recorded. */
    engineVersion: text(),
    /** Path or URL of a clip shown above the simulation (split-screen); null when none. */
    clip: text(),
    status: renderStatus().notNull().default("queued"),
    /** How often a worker took this render; more than one means that it went silent before. */
    attempts: integer().notNull().default(0),
    /** Proves that a report comes from the worker that has this render now. New each time it is taken. */
    leaseId: uuid().unique(),
    /** Until when the render is that worker's. Its reports extend this; after it, any worker may take the render. */
    leaseUntil: timestamp({ withTimezone: true }),
    progress: doublePrecision().notNull().default(0),
    framesDone: integer().notNull().default(0),
    framesTotal: integer(),
    /** The video's name in storage; null when it is not there (yet, or any more). */
    videoKey: text(),
    fileBytes: bigint({ mode: "number" }),
    /** A small JPEG, kept after the video itself is gone. */
    thumbnail: bytea(),
    durationSeconds: doublePrecision(),
    finishTime: doublePrecision(),
    eventCounts: jsonb().$type<Record<string, number>>(),
    /** When each kind of event happened, in seconds. */
    timeline: jsonb().$type<Record<string, number[]>>(),
    renderSeconds: doublePrecision(),
    error: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    /** Deleted in the dashboard. The row goes too once its video is gone, unless a published post still needs it. */
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.sim), index().on(t.createdAt)],
);

/** The render worker's last call, so the dashboard can tell whether it is running and on which code. */
export const workers = reels.table("workers", {
  id: text().primaryKey(),
  seenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  /** Version of each simulation's code there. */
  versions: jsonb().$type<Record<string, string>>().notNull().default({}),
});

/** A render published to one platform. */
export const posts = reels.table(
  "posts",
  {
    id: uuid().primaryKey().defaultRandom(),
    renderId: uuid()
      .notNull()
      .references(() => renders.id, { onDelete: "cascade" }),
    platform: platform().notNull(),
    status: postStatus().notNull().default("queued"),
    title: text().notNull(),
    description: text(),
    /** Null for posts from before it was recorded. */
    privacy: privacy(),
    /** The platform's reference to the upload, saved before the video is sent, to ask later what became of it. */
    uploadRef: text(),
    /** When the last upload began. */
    startedAt: timestamp({ withTimezone: true }),
    remoteId: text(),
    url: text(),
    error: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [unique().on(t.renderId, t.platform)],
);

/** A connected platform account (one per platform for now: your own channel). */
export const accounts = reels.table("accounts", {
  platform: platform().primaryKey(),
  /** Channel / user id on the platform, and its display name. */
  externalId: text().notNull(),
  name: text().notNull(),
  refreshToken: text().notNull(),
  scopes: text().notNull(),
  connectedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Cumulative counters for a post at one moment; growth is the difference between snapshots. */
export const metricSnapshots = reels.table(
  "metric_snapshots",
  {
    id: uuid().primaryKey().defaultRandom(),
    postId: uuid()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    takenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    views: integer().notNull().default(0),
    likes: integer().notNull().default(0),
    comments: integer().notNull().default(0),
    shares: integer().notNull().default(0),
    /** Retention, where the platform reports it. */
    avgViewSeconds: doublePrecision(),
    avgViewPercent: doublePrecision(),
  },
  (t) => [index().on(t.postId, t.takenAt)],
);

/** What was asked of the video storage in a month, such as "2026-12" (UTC), to stay inside its free allowance. */
export const storageUsage = reels.table("storage_usage", {
  month: text().primaryKey(),
  writes: integer().notNull().default(0),
  reads: integer().notNull().default(0),
});

export type Render = typeof renders.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Privacy = (typeof privacy.enumValues)[number];
export type Account = typeof accounts.$inferSelect;
export type MetricSnapshot = typeof metricSnapshots.$inferSelect;

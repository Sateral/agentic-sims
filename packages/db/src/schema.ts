import {
  bigint,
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
export const postStatus = reels.enum("post_status", ["queued", "uploading", "published", "failed"]);

/**
 * Catalog of simulations the worker can render. The worker upserts it on start-up from the
 * folders in /simulations, so the dashboard never has to load simulation code itself.
 */
export const simulations = reels.table("simulations", {
  id: text().primaryKey(),
  name: text().notNull(),
  description: text(),
  /** JSON Schema of the parameters (from the simulation's zod schema). */
  paramsSchema: jsonb().$type<Record<string, unknown>>().notNull(),
  defaults: jsonb().$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** One video produced from one simulation seed. */
export const renders = reels.table(
  "renders",
  {
    id: uuid().primaryKey().defaultRandom(),
    sim: text().notNull(),
    /** Null until the worker picks one ("auto" seed). */
    seed: integer(),
    /** Parameter overrides requested; `params` holds the resolved values once rendered. */
    overrides: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    params: jsonb().$type<Record<string, unknown>>(),
    hook: text(),
    /** Path or URL of a clip shown above the simulation (split-screen); null when none. */
    clip: text(),
    status: renderStatus().notNull().default("queued"),
    progress: doublePrecision().notNull().default(0),
    framesDone: integer().notNull().default(0),
    framesTotal: integer(),
    filePath: text(),
    fileBytes: bigint({ mode: "number" }),
    durationSeconds: doublePrecision(),
    finishTime: doublePrecision(),
    eventCounts: jsonb().$type<Record<string, number>>(),
    renderSeconds: doublePrecision(),
    error: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    /** Deleted in the dashboard. The row goes too once its file is gone, unless a published post still needs it. */
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.sim), index().on(t.createdAt)],
);

/** The render worker's last sign of life, so the dashboard can tell whether it is running. */
export const workers = reels.table("workers", {
  id: text().primaryKey(),
  seenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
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

export type Simulation = typeof simulations.$inferSelect;
export type Render = typeof renders.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type MetricSnapshot = typeof metricSnapshots.$inferSelect;

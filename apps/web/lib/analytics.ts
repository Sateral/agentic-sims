import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { db, metricSnapshots, posts, renders } from "@reels/db";

export const RANGES = { "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", all: "All time" } as const;
export const GROUPS = { sim: "Simulation", platform: "Platform", clip: "Clip on top" } as const;

export interface Filters {
  range: keyof typeof RANGES;
  sim?: string;
  platform?: (typeof posts.platform.enumValues)[number];
  clip?: "with" | "without";
  group: keyof typeof GROUPS;
}

type Params = Record<string, string | string[] | undefined>;
const pick = <T extends string>(value: unknown, allowed: readonly T[]) =>
  allowed.find((a) => a === value);

/** Reads filters from the URL, ignoring anything unexpected. */
export function parseFilters(p: Params): Filters {
  return {
    range: pick(p.range, Object.keys(RANGES) as (keyof typeof RANGES)[]) ?? "30",
    sim: typeof p.sim === "string" && p.sim ? p.sim : undefined,
    platform: pick(p.platform, posts.platform.enumValues),
    clip: pick(p.clip, ["with", "without"] as const),
    group: pick(p.group, Object.keys(GROUPS) as (keyof typeof GROUPS)[]) ?? "sim",
  };
}

const DAY = 86_400_000;
const startOfDay = (t: number) => Math.floor(t / DAY) * DAY;

export interface PostStats {
  id: string;
  renderId: string;
  /** The render was deleted, so it has no page any more. */
  deleted: boolean;
  title: string;
  url: string | null;
  platform: string;
  sim: string;
  clip: boolean;
  publishedAt: Date;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  avgViewPercent: number | null;
  measuredAt: Date | null;
}

/** Everything the analytics page shows, for one set of filters. */
export async function getAnalytics(f: Filters) {
  const since = f.range === "all" ? null : new Date(startOfDay(Date.now()) - (Number(f.range) - 1) * DAY);
  const where: SQL[] = [eq(posts.status, "published"), isNotNull(posts.publishedAt)];
  if (since) where.push(gte(posts.publishedAt, since));
  if (f.sim) where.push(eq(renders.sim, f.sim));
  if (f.platform) where.push(eq(posts.platform, f.platform));
  if (f.clip) where.push(f.clip === "with" ? isNotNull(renders.clip) : isNull(renders.clip));

  const published = await db()
    .select({ post: posts, sim: renders.sim, clip: renders.clip, deletedAt: renders.deletedAt })
    .from(posts)
    .innerJoin(renders, eq(posts.renderId, renders.id))
    .where(and(...where))
    .orderBy(desc(posts.publishedAt));

  const ids = published.map((p) => p.post.id);
  const snapshots = ids.length
    ? await db()
        .select()
        .from(metricSnapshots)
        .where(inArray(metricSnapshots.postId, ids))
        .orderBy(metricSnapshots.takenAt)
    : [];

  // Latest snapshot per post (snapshots are sorted oldest first).
  const latest = new Map(snapshots.map((s) => [s.postId, s]));
  const rows: PostStats[] = published.map(({ post, sim, clip, deletedAt }) => {
    const s = latest.get(post.id);
    return {
      id: post.id,
      renderId: post.renderId,
      deleted: deletedAt !== null,
      title: post.title,
      url: post.url,
      platform: post.platform,
      sim,
      clip: clip !== null,
      publishedAt: post.publishedAt!,
      views: s?.views ?? 0,
      likes: s?.likes ?? 0,
      comments: s?.comments ?? 0,
      shares: s?.shares ?? 0,
      avgViewPercent: s?.avgViewPercent ?? null,
      measuredAt: s?.takenAt ?? null,
    };
  });

  // Total views at the end of each day: every post counts its last known value up to that day.
  // Start at the first publish in view rather than the range start, so the line has no long flat lead-in.
  const first = Math.min(...rows.map((r) => r.publishedAt.getTime()), Date.now());
  const today = startOfDay(Date.now());
  const current = new Map<string, number>();
  const daily: { day: string; views: number }[] = [];
  let i = 0;
  for (let day = startOfDay(first); day <= today; day += DAY) {
    for (; i < snapshots.length && snapshots[i].takenAt.getTime() < day + DAY; i++) current.set(snapshots[i].postId, snapshots[i].views);
    daily.push({ day: new Date(day).toISOString().slice(0, 10), views: [...current.values()].reduce((a, b) => a + b, 0) });
  }

  const groupKey = (r: PostStats) => (f.group === "sim" ? r.sim : f.group === "platform" ? r.platform : r.clip ? "With clip" : "No clip");
  const groups = new Map<string, PostStats[]>();
  for (const r of rows) groups.set(groupKey(r), [...(groups.get(groupKey(r)) ?? []), r]);
  const byGroup = [...groups]
    .map(([label, items]) => ({ label, posts: items.length, avgViews: Math.round(sum(items, "views") / items.length) }))
    .sort((a, b) => b.avgViews - a.avgViews);

  const retention = rows.filter((r) => r.avgViewPercent !== null);
  return {
    rows,
    daily,
    byGroup,
    totals: {
      posts: rows.length,
      views: sum(rows, "views"),
      avgViews: rows.length ? Math.round(sum(rows, "views") / rows.length) : 0,
      avgViewPercent: retention.length ? sum(retention, "avgViewPercent") / retention.length : null,
    },
  };
}

function sum<K extends keyof PostStats>(rows: PostStats[], key: K) {
  return rows.reduce((total, r) => total + Number(r[key] ?? 0), 0);
}

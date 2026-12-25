import { and, desc, eq, gte, isNotNull, isNull, sql, sum, type SQL } from "drizzle-orm";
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

  // The newest measurement of each post.
  const latest = db()
    .select()
    .from(metricSnapshots)
    .where(eq(metricSnapshots.postId, posts.id))
    .orderBy(desc(metricSnapshots.takenAt))
    .limit(1)
    .as("latest");
  // How much each measurement adds to the one before. Added up in the database, as there are about 90 for every post.
  const growth = db()
    .select({
      day: sql<string>`to_char(${metricSnapshots.takenAt} at time zone 'utc', 'YYYY-MM-DD')`.as("day"),
      views: sql<number>`${metricSnapshots.views} - lag(${metricSnapshots.views}, 1, 0) over (partition by ${metricSnapshots.postId} order by ${metricSnapshots.takenAt})`.as("grown"),
    })
    .from(metricSnapshots)
    .innerJoin(posts, eq(metricSnapshots.postId, posts.id))
    .innerJoin(renders, eq(posts.renderId, renders.id))
    .where(and(...where))
    .as("growth");
  const [rows, grown] = await Promise.all([
    db()
      .select({
        id: posts.id,
        renderId: posts.renderId,
        deleted: sql<boolean>`${renders.deletedAt} is not null`,
        title: posts.title,
        url: posts.url,
        platform: posts.platform,
        sim: renders.sim,
        clip: sql<boolean>`${renders.clip} is not null`,
        publishedAt: sql<Date>`${posts.publishedAt}`.mapWith(posts.publishedAt),
        views: sql<number>`coalesce(${latest.views}, 0)`,
        likes: sql<number>`coalesce(${latest.likes}, 0)`,
        comments: sql<number>`coalesce(${latest.comments}, 0)`,
        shares: sql<number>`coalesce(${latest.shares}, 0)`,
        avgViewPercent: latest.avgViewPercent,
        measuredAt: latest.takenAt,
      })
      .from(posts)
      .innerJoin(renders, eq(posts.renderId, renders.id))
      .leftJoinLateral(latest, sql`true`)
      .where(and(...where))
      .orderBy(desc(posts.publishedAt)) satisfies Promise<PostStats[]>,
    db().select({ day: growth.day, views: sum(growth.views).mapWith(Number) }).from(growth).groupBy(growth.day),
  ]);

  // Total views at the end of each day. Starts at the first publish in view rather than the range start, so the line has
  // no long flat lead-in.
  const first = Math.min(...rows.map((r) => r.publishedAt.getTime()), Date.now());
  const grownOn = new Map(grown.map((g) => [g.day, g.views]));
  const daily: { day: string; views: number }[] = [];
  let views = 0;
  for (let time = startOfDay(first); time <= Date.now(); time += DAY) {
    const day = new Date(time).toISOString().slice(0, 10);
    daily.push({ day, views: (views += grownOn.get(day) ?? 0) });
  }

  const groupKey = (r: PostStats) => (f.group === "sim" ? r.sim : f.group === "platform" ? r.platform : r.clip ? "With clip" : "No clip");
  const groups = new Map<string, PostStats[]>();
  for (const r of rows) groups.set(groupKey(r), [...(groups.get(groupKey(r)) ?? []), r]);
  const byGroup = [...groups]
    .map(([label, items]) => ({ label, posts: items.length, avgViews: Math.round(total(items, "views") / items.length) }))
    .sort((a, b) => b.avgViews - a.avgViews);

  const retention = rows.filter((r) => r.avgViewPercent !== null);
  return {
    rows,
    daily,
    byGroup,
    totals: {
      posts: rows.length,
      views: total(rows, "views"),
      avgViews: rows.length ? Math.round(total(rows, "views") / rows.length) : 0,
      avgViewPercent: retention.length ? total(retention, "avgViewPercent") / retention.length : null,
    },
  };
}

function total<K extends keyof PostStats>(rows: PostStats[], key: K) {
  return rows.reduce((so, r) => so + Number(r[key] ?? 0), 0);
}

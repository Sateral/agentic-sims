import { and, eq, isNotNull, max } from "drizzle-orm";
import { accounts, db, metricSnapshots, posts } from "@reels/db";
import { youtubeMetrics } from "./youtube";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MINUTE = 60_000;

/** How often a post is measured: hourly while it is fresh, daily later, never after 30 days. */
function interval(ageMs: number): number | null {
  if (ageMs < 2 * DAY) return HOUR;
  if (ageMs < 7 * DAY) return 6 * HOUR;
  if (ageMs < 30 * DAY) return DAY;
  return null;
}

let running: Promise<number> | undefined;

/**
 * Takes a snapshot of every published post that is due (or all of them with `force`) and returns
 * how many. Runs anywhere with database access: the dashboard, its hourly schedule and the worker.
 */
export function collectMetrics(force = false): Promise<number> {
  running ??= collect(force).finally(() => (running = undefined));
  return running;
}

async function collect(force: boolean): Promise<number> {
  const [youtube] = await db().select({ platform: accounts.platform }).from(accounts).where(eq(accounts.platform, "youtube"));
  if (!youtube) return 0;
  const rows = await db()
    .select({ id: posts.id, remoteId: posts.remoteId, publishedAt: posts.publishedAt, last: max(metricSnapshots.takenAt) })
    .from(posts)
    .leftJoin(metricSnapshots, eq(metricSnapshots.postId, posts.id))
    .where(and(eq(posts.platform, "youtube"), eq(posts.status, "published"), isNotNull(posts.remoteId)))
    .groupBy(posts.id);

  const now = Date.now();
  const due = rows.filter((r) => {
    const every = force ? 6 * MINUTE : interval(now - (r.publishedAt?.getTime() ?? now));
    return every !== null && (!r.last || now - r.last.getTime() >= every - 5 * MINUTE);
  });
  if (due.length === 0) return 0;

  const oldest = new Date(Math.min(...due.map((r) => r.publishedAt?.getTime() ?? now)));
  const metrics = await youtubeMetrics(
    due.map((r) => r.remoteId!),
    oldest,
  );
  const snapshots = due.flatMap((r) => {
    const m = metrics.get(r.remoteId!);
    return m ? [{ postId: r.id, ...m }] : [];
  });
  if (snapshots.length > 0) await db().insert(metricSnapshots).values(snapshots);
  return snapshots.length;
}

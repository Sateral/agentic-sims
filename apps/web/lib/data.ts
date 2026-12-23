import "server-only";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { accounts, db, posts, renders, simulations, workers } from "@reels/db";
import { CHECK_IN_SECONDS } from "@reels/worker";

export async function listSimulations() {
  return db().select().from(simulations).orderBy(simulations.name);
}

export async function listRenders(limit = 100) {
  return db()
    .select({
      render: renders,
      posts: count(posts.id),
      published: sql<boolean>`coalesce(bool_or(${posts.status} = 'published'), false)`,
    })
    .from(renders)
    .leftJoin(posts, eq(posts.renderId, renders.id))
    .where(isNull(renders.deletedAt))
    .groupBy(renders.id)
    .orderBy(desc(renders.createdAt))
    .limit(limit);
}

export async function getRender(id: string) {
  const [render] = await db().select().from(renders).where(and(eq(renders.id, id), isNull(renders.deletedAt)));
  if (!render) return null;
  const renderPosts = await db().select().from(posts).where(eq(posts.renderId, id)).orderBy(posts.platform);
  return { render, posts: renderPosts };
}

export async function renderCounts() {
  const rows = await db().select({ status: renders.status, n: count() }).from(renders).where(isNull(renders.deletedAt)).groupBy(renders.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<(typeof rows)[number]["status"], number>>;
}

export async function publishedCount() {
  const [row] = await db().select({ n: count() }).from(posts).where(eq(posts.status, "published"));
  return row.n;
}

export interface WorkerStatus {
  online: boolean;
  /** Null when it was shut down properly or has never run. */
  seenAt: Date | null;
}

export async function workerStatus(): Promise<WorkerStatus> {
  const [row] = await db()
    .select({ seenAt: workers.seenAt, age: sql<number>`extract(epoch from now() - ${workers.seenAt})`.mapWith(Number) })
    .from(workers);
  return { online: row !== undefined && row.age < CHECK_IN_SECONDS * 3, seenAt: row?.seenAt ?? null };
}

/** What the sidebar shows on every page: the catalog, the active render count, the YouTube account and the worker. */
export async function sidebarData() {
  const [sims, [active], [youtube], worker] = await Promise.all([
    db().select({ id: simulations.id, name: simulations.name }).from(simulations).orderBy(simulations.name),
    db().select({ n: count() }).from(renders).where(and(inArray(renders.status, ["queued", "rendering"]), isNull(renders.deletedAt))),
    db().select({ name: accounts.name }).from(accounts).where(eq(accounts.platform, "youtube")),
    workerStatus(),
  ]);
  return { sims, activeRenders: active.n, youtube: youtube ?? null, workerOnline: worker.online };
}

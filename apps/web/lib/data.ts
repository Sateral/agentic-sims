import "server-only";
import { count, desc, eq, sql } from "drizzle-orm";
import { db, posts, renders, simulations } from "@reels/db";

export async function listSimulations() {
  return db().select().from(simulations).orderBy(simulations.name);
}

export async function listRenders(limit = 100) {
  return db()
    .select({
      render: renders,
      posts: sql<number>`(select count(*) from ${posts} where ${posts.renderId} = ${renders.id})`.mapWith(Number),
    })
    .from(renders)
    .orderBy(desc(renders.createdAt))
    .limit(limit);
}

export async function getRender(id: string) {
  const [render] = await db().select().from(renders).where(eq(renders.id, id));
  if (!render) return null;
  const renderPosts = await db().select().from(posts).where(eq(posts.renderId, id)).orderBy(posts.platform);
  return { render, posts: renderPosts };
}

export async function renderCounts() {
  const rows = await db().select({ status: renders.status, n: count() }).from(renders).groupBy(renders.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<(typeof rows)[number]["status"], number>>;
}

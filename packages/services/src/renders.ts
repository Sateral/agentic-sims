import { and, count, desc, eq, getTableColumns, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Recipe } from "@reels/core";
import { db, posts, renders, type Post, type Render } from "@reels/db";
import { cleanUp } from "./storage";

/** A render as lists show it, without the bulky parts. */
export type RenderSummary = Omit<Render, "timeline" | "thumbnail" | "leaseId" | "leaseUntil"> & { hasThumbnail: boolean };

const { timeline: _timeline, thumbnail: _thumbnail, leaseId: _leaseId, leaseUntil: _leaseUntil, ...columns } = getTableColumns(renders);
/** A render whose worker went silent is waiting again, for whichever worker takes it next. */
const status = sql<Render["status"]>`case when ${renders.status} = 'rendering' and ${renders.leaseUntil} < now() then 'queued' else ${renders.status} end`;
const summary = { ...columns, status, hasThumbnail: sql<boolean>`${renders.thumbnail} is not null` };

// --- Reading

export async function listRenders(limit = 100): Promise<{ render: RenderSummary; posts: number; published: boolean }[]> {
  return db()
    .select({
      render: summary,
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

export async function getRender(id: string): Promise<{ render: RenderSummary; posts: Post[] } | null> {
  const [render] = await db().select(summary).from(renders).where(and(eq(renders.id, id), isNull(renders.deletedAt)));
  if (!render) return null;
  return { render, posts: await db().select().from(posts).where(eq(posts.renderId, id)).orderBy(posts.platform) };
}

export async function renderCounts(): Promise<Partial<Record<Render["status"], number>>> {
  const rows = await db().select({ status: renders.status, n: count() }).from(renders).where(isNull(renders.deletedAt)).groupBy(renders.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export async function getThumbnail(id: string): Promise<Buffer | null> {
  const [row] = await db().select({ thumbnail: renders.thumbnail }).from(renders).where(eq(renders.id, id));
  return row?.thumbnail ?? null;
}

// --- Dashboard and command line

export interface QueueRender {
  recipe: Recipe;
  /** The settings someone chose; the recipe holds all of them. */
  overrides: Record<string, unknown>;
  /** Version of the simulation code the recipe was made with. */
  engineVersion: string;
  clip?: string | null;
}

/** Queues a render, with everything that decides how the video looks. The row itself is the queue (see `claimRender`). */
export async function queueRender({ recipe, overrides, engineVersion, clip = null }: QueueRender): Promise<RenderSummary> {
  const [row] = await db()
    .insert(renders)
    .values({ ...recipe, overrides, engineVersion, clip })
    .returning(summary);
  return row;
}

/**
 * Puts a failed render back in the queue, with its recipe made again as the code may have changed since. Also for one
 * that still waits, but for code that no worker has any more.
 */
export async function retryRender(id: string, recipe: Recipe, engineVersion: string): Promise<void> {
  const outdated = and(eq(renders.status, "queued"), ne(renders.engineVersion, engineVersion));
  await db()
    .update(renders)
    .set({ ...recipe, engineVersion, status: "queued", attempts: 0, progress: 0, framesDone: 0, error: null, completedAt: null })
    .where(and(eq(renders.id, id), or(eq(renders.status, "failed"), outdated), isNull(renders.deletedAt)));
}

/**
 * Deletes renders and their videos. A running render stops, and uploads that have not started are dropped.
 * Published posts keep their row, so their views stay in the analytics.
 */
export async function deleteRenders(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const [uploading] = await db()
    .select({ id: posts.id })
    .from(posts)
    .where(and(inArray(posts.renderId, ids), eq(posts.status, "uploading")));
  if (uploading) throw new Error("This video is being uploaded. Delete it when the upload is done.");

  await db().update(renders).set({ deletedAt: new Date() }).where(and(inArray(renders.id, ids), isNull(renders.deletedAt)));
  await db().delete(posts).where(and(inArray(posts.renderId, ids), ne(posts.status, "published")));
  await cleanUp();
}

export async function deleteFailedRenders(): Promise<void> {
  const failed = await db().select({ id: renders.id }).from(renders).where(and(eq(renders.status, "failed"), isNull(renders.deletedAt)));
  await deleteRenders(failed.map((r) => r.id));
}

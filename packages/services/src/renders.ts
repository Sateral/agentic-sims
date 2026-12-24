import { and, count, desc, eq, getTableColumns, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Recipe } from "@reels/core";
import { db, posts, renders, type Post, type Render } from "@reels/db";
import { purgeRender } from "./files";
import { sendCleanupJob, sendRenderJob } from "./queue";

/** A render as lists show it, without the bulky timeline. */
export type RenderSummary = Omit<Render, "timeline">;

const { timeline: _, ...summary } = getTableColumns(renders);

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

// --- Dashboard and command line

export interface QueueRender {
  recipe: Recipe;
  /** The settings someone chose; the recipe holds all of them. */
  overrides: Record<string, unknown>;
  /** Version of the simulation code the recipe was made with. */
  engineVersion: string;
  clip?: string | null;
}

/** Records a render, with everything that decides how the video looks, and queues it. */
export async function queueRender({ recipe, overrides, engineVersion, clip = null }: QueueRender): Promise<RenderSummary> {
  const [row] = await db()
    .insert(renders)
    .values({ ...recipe, overrides, engineVersion, clip })
    .returning(summary);
  try {
    await sendRenderJob(row.id);
  } catch (err) {
    // Never leave a row that no job will ever pick up.
    await db().delete(renders).where(eq(renders.id, row.id));
    throw err;
  }
  return row;
}

/** Puts a failed render back in the queue, with its recipe made again as the code may have changed since. */
export async function retryRender(id: string, recipe: Recipe, engineVersion: string): Promise<void> {
  const [row] = await db()
    .update(renders)
    .set({ ...recipe, engineVersion, status: "queued", progress: 0, framesDone: 0, error: null, completedAt: null })
    .where(and(eq(renders.id, id), eq(renders.status, "failed"), isNull(renders.deletedAt)))
    .returning({ id: renders.id });
  if (!row) return;
  try {
    await sendRenderJob(id);
  } catch (err) {
    await failRender(id, "Could not queue this render. Try again.");
    throw err;
  }
}

/**
 * Deletes renders. They disappear from the dashboard at once; a file on another machine is removed
 * by the worker there. A running render stops, and uploads that have not started are dropped.
 * Published posts keep their row, so their views stay in the analytics.
 */
export async function deleteRenders(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const [uploading] = await db()
    .select({ id: posts.id })
    .from(posts)
    .where(and(inArray(posts.renderId, ids), eq(posts.status, "uploading")));
  if (uploading) throw new Error("This video is being uploaded. Delete it when the upload is done.");

  const rows = await db()
    .update(renders)
    .set({ deletedAt: new Date() })
    .where(and(inArray(renders.id, ids), isNull(renders.deletedAt)))
    .returning(summary);
  await db().delete(posts).where(and(inArray(posts.renderId, ids), ne(posts.status, "published")));

  let left = 0;
  for (const row of rows) if (!(await purgeRender(row))) left++;
  if (left > 0) await sendCleanupJob();
}

export async function deleteFailedRenders(): Promise<void> {
  const failed = await db().select({ id: renders.id }).from(renders).where(and(eq(renders.status, "failed"), isNull(renders.deletedAt)));
  await deleteRenders(failed.map((r) => r.id));
}

// --- Render machine

export interface RenderReport {
  frames: number;
  file: string;
  fileBytes: number;
  seconds: number;
  finishTime: number | null;
  renderSeconds: number;
  /** When each kind of event happened, in seconds. */
  timeline: Record<string, number[]>;
}

/**
 * Takes a queued render, or returns null when there is nothing to do: it was deleted, is already done,
 * or was made with other simulation code than this machine has, which would give a different video.
 */
export async function startRender(id: string, versionHere: (sim: string) => string | undefined): Promise<(Recipe & { id: string }) | null> {
  const [row] = await db().select(summary).from(renders).where(eq(renders.id, id));
  // A job can run twice (an expired job retried after a manual retry); never redo finished work.
  if (!row || row.deletedAt || row.status === "done") return null;
  if (row.seed === null || row.params === null) {
    await failRender(id, "This render was queued by an older version. Press Retry render.");
    return null;
  }
  if (row.engineVersion && row.engineVersion !== versionHere(row.sim)) {
    await failRender(
      id,
      "The worker and the dashboard have different simulation code. On the worker's PC, run git pull and npm install, restart what runs there, then retry.",
    );
    return null;
  }
  await db().update(renders).set({ status: "rendering", startedAt: new Date(), progress: 0, framesDone: 0, error: null }).where(eq(renders.id, id));
  return { id, sim: row.sim, seed: row.seed, params: row.params, hook: row.hook ?? "" };
}

/** Records progress. True when the render was deleted meanwhile, so the machine can stop. */
export async function reportProgress(id: string, frames: number, totalFrames: number): Promise<boolean> {
  const [now] = await db()
    .update(renders)
    .set({ framesDone: frames, framesTotal: totalFrames, progress: Math.min(0.99, frames / totalFrames) })
    .where(eq(renders.id, id))
    .returning({ deletedAt: renders.deletedAt });
  return !now || now.deletedAt !== null;
}

export async function finishRender(id: string, out: RenderReport): Promise<void> {
  const [done] = await db()
    .update(renders)
    .set({
      status: "done",
      progress: 1,
      framesDone: out.frames,
      framesTotal: out.frames,
      filePath: out.file,
      fileBytes: out.fileBytes,
      durationSeconds: out.seconds,
      finishTime: out.finishTime,
      renderSeconds: out.renderSeconds,
      timeline: out.timeline,
      eventCounts: Object.fromEntries(Object.entries(out.timeline).map(([type, times]) => [type, times.length])),
      completedAt: new Date(),
    })
    .where(eq(renders.id, id))
    .returning(summary);
  if (done?.deletedAt) await purgeRender(done, true); // deleted in the last moments
}

export async function failRender(id: string, error: string): Promise<void> {
  await db().update(renders).set({ status: "failed", error, completedAt: new Date() }).where(eq(renders.id, id));
}

/** The machine stopped rendering because the render was deleted. */
export async function abandonRender(id: string): Promise<void> {
  await purgeRender({ id, status: "failed", filePath: null });
}

/** Where a finished video is, for playing it on the machine that rendered it. */
export async function videoFile(id: string): Promise<string | null> {
  const [row] = await db().select({ filePath: renders.filePath }).from(renders).where(eq(renders.id, id));
  return row?.filePath ?? null;
}

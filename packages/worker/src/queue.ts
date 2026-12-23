import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { databaseUrl, db, posts, renders, type Post, type Render } from "@reels/db";
import { purgeRender } from "./cleanup";

export const QUEUES = { render: "render", publish: "publish", metrics: "metrics", cleanup: "cleanup" } as const;

/** How often the worker reports that it is running. */
export const CHECK_IN_SECONDS = 30;

export interface RenderJob {
  renderId: string;
}

export interface PublishJob {
  postId: string;
  privacy: "private" | "unlisted" | "public";
}

/** Jobs wait this long for the worker to come back before the queue drops them. */
const WAIT_FOR_WORKER = 90 * 24 * 60 * 60;

let boss: Promise<PgBoss> | undefined;

/**
 * Shared pg-boss instance, on the direct (non-pooled) URL as the queue needs session features.
 * "producer" only sends jobs (the dashboard, CLI); "worker" also runs queue maintenance.
 */
export function queue(role: "producer" | "worker" = "producer"): Promise<PgBoss> {
  boss ??= (async () => {
    const worker = role === "worker";
    const b = new PgBoss({ connectionString: databaseUrl("direct"), max: worker ? 4 : 2, supervise: worker, schedule: worker });
    b.on("error", (err) => console.error("[queue]", err));
    await b.start();
    for (const name of Object.values(QUEUES)) await b.createQueue(name);
    return b;
  })();
  return boss;
}

export interface EnqueueRender {
  sim: string;
  /** Omit or null to let the worker pick a seed whose ending lands in its finish window. */
  seed?: number | null;
  params?: Record<string, unknown>;
  clip?: string | null;
}

/**
 * Records a render and queues it for the worker. Deliberately free of simulation and renderer
 * imports, so the dashboard can call it without bundling Playwright or simulation code.
 */
export async function enqueueRender(req: EnqueueRender): Promise<Render> {
  const [row] = await db()
    .insert(renders)
    .values({ sim: req.sim, seed: req.seed ?? null, overrides: req.params ?? {}, clip: req.clip ?? null })
    .returning();
  try {
    await sendRenderJob(row.id);
  } catch (err) {
    // Never leave a row that no job will ever pick up.
    await db().delete(renders).where(eq(renders.id, row.id));
    throw err;
  }
  return row;
}

/** Puts a failed render back in the queue with the same simulation, seed and parameters. */
export async function retryRender(renderId: string): Promise<void> {
  await db()
    .update(renders)
    .set({ status: "queued", progress: 0, framesDone: 0, error: null, completedAt: null })
    .where(eq(renders.id, renderId));
  await sendRenderJob(renderId);
}

async function sendRenderJob(renderId: string): Promise<void> {
  const q = await queue();
  await q.send(QUEUES.render, { renderId } satisfies RenderJob, {
    retryLimit: 1,
    expireInSeconds: 60 * 60,
    retentionSeconds: WAIT_FOR_WORKER,
  });
}

export interface EnqueuePost {
  renderId: string;
  platform: Post["platform"];
  title: string;
  description?: string;
  privacy: PublishJob["privacy"];
}

/** Records a post (one per render per platform) and queues the upload. Re-posting a failed post reuses its row. */
export async function enqueuePost(req: EnqueuePost): Promise<Post> {
  const values = { renderId: req.renderId, platform: req.platform, title: req.title, description: req.description ?? null };
  const [row] = await db()
    .insert(posts)
    .values(values)
    .onConflictDoUpdate({
      target: [posts.renderId, posts.platform],
      set: { ...values, status: "queued", error: null },
      setWhere: eq(posts.status, "failed"),
    })
    .returning();
  if (!row) throw new Error(`This render already has a ${req.platform} post that is not failed`);
  const q = await queue();
  await q.send(QUEUES.publish, { postId: row.id, privacy: req.privacy } satisfies PublishJob, {
    retryLimit: 2,
    retryDelay: 60,
    retentionSeconds: WAIT_FOR_WORKER,
  });
  return row;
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
    .returning();
  await db().delete(posts).where(and(inArray(posts.renderId, ids), ne(posts.status, "published")));

  let left = 0;
  for (const row of rows) if (!(await purgeRender(row))) left++;
  if (left > 0) await (await queue()).send(QUEUES.cleanup, {});
}

import { eq, sql } from "drizzle-orm";
import { db, posts, renders, workers } from "@reels/db";
import { purgeDeleted } from "./files";
import { collectMetrics } from "./metrics";
import { publishPost } from "./posts";
import { closeQueue, QUEUES, queue, type PublishJob, type RenderJob } from "./queue";

export { closeQueue };

/** How often the worker reports that it is running. */
const CHECK_IN_SECONDS = 30;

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

/** Tells the dashboard this worker is running. */
const checkIn = () =>
  db()
    .insert(workers)
    .values({ id: "main", seenAt: new Date() })
    .onConflictDoUpdate({ target: workers.id, set: { seenAt: new Date() } })
    .then(() => {}, (err) => console.error("[check-in]", err));

/**
 * Processes jobs until the returned function is called. The machine only supplies `render`; the rest
 * is here because videos still live on its disk (uploads, cleanup) and leaves with step 4.
 */
export async function runWorker(render: (renderId: string) => Promise<void>): Promise<() => Promise<void>> {
  // A single worker runs at a time, so anything still under way was cut off by a previous stop.
  await db().update(renders).set({ status: "failed", error: "The worker stopped during this render." }).where(eq(renders.status, "rendering"));
  await db()
    .update(posts)
    .set({ status: "failed", error: "The worker stopped during this upload. Check the channel before posting it again." })
    .where(eq(posts.status, "uploading"));
  await purgeDeleted();

  const q = await queue("worker");
  // One render at a time: each one already uses the whole GPU and encoder.
  await q.work<RenderJob>(QUEUES.render, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => render(job.data.renderId));
  await q.work<PublishJob>(QUEUES.publish, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => publishPost(job.data.postId));
  await q.work(QUEUES.cleanup, { localConcurrency: 1, pollingIntervalSeconds: 10 }, purgeDeleted);
  // The hosted dashboard does the same check, and each post is only measured when it is due.
  await q.schedule(QUEUES.metrics, "5 * * * *");
  await q.work(QUEUES.metrics, { localConcurrency: 1, pollingIntervalSeconds: 60 }, async () => {
    const n = await collectMetrics();
    if (n > 0) console.log(`[metrics] ${n} snapshot${n === 1 ? "" : "s"}`);
  });

  await checkIn();
  const timer = setInterval(checkIn, CHECK_IN_SECONDS * 1000);
  return async () => {
    clearInterval(timer);
    await db().delete(workers).catch(() => {});
    await q.stop({ graceful: true, timeout: 30_000 });
  };
}

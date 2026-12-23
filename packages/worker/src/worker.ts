import { eq } from "drizzle-orm";
import { db, posts, renders, workers } from "@reels/db";
import { collectMetrics, uploadToYouTube } from "@reels/platforms";
import { DEFAULT_FINISH_WINDOW } from "@reels/core";
import { findSeed, getSimulation, renderVideo } from "@reels/renderer";
import { syncCatalog } from "./catalog";
import { purgeDeleted, purgeRender } from "./cleanup";
import { CHECK_IN_SECONDS, QUEUES, queue, type PublishJob, type RenderJob } from "./queue";

/** Picks a seed whose ending lands in the simulation's finish window (milliseconds of headless simulation). */
async function autoSeed(sim: string, params: Record<string, unknown>): Promise<number> {
  const { def } = await getSimulation(sim);
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
  const from = Math.floor(Math.random() * 1e6);
  const hit = findSeed(def, from, 500, [min, max], params);
  if (!hit) throw new Error(`No seed in ${from}..${from + 500} finishes between ${min} and ${max} s with these parameters`);
  return hit.seed;
}

/** Renders one queued video, keeping its row's status and progress current for the dashboard. */
async function runRender(renderId: string): Promise<void> {
  const [row] = await db().select().from(renders).where(eq(renders.id, renderId));
  if (!row || row.deletedAt) return; // deleted while it waited in the queue
  // A job can run twice (an expired job retried after a manual retry); never redo finished work.
  if (row.status === "done") return;
  const update = (values: Partial<typeof renders.$inferInsert>) =>
    db().update(renders).set(values).where(eq(renders.id, renderId));

  const stop = new AbortController();
  await update({ status: "rendering", startedAt: new Date(), progress: 0, framesDone: 0, error: null });
  try {
    const seed = row.seed ?? (await autoSeed(row.sim, row.overrides));
    if (row.seed === null) await update({ seed });
    const out = await renderVideo({
      sim: row.sim,
      seed,
      params: row.overrides,
      fileName: `${row.sim}-seed${seed}-${row.id.slice(0, 8)}.mp4`,
      log: (m) => console.log(`[${row.id.slice(0, 8)}] ${m}`),
      signal: stop.signal,
      onProgress: ({ frames, totalFrames }) => {
        // Fire and forget: a slow write must never stall frame capture.
        update({ framesDone: frames, framesTotal: totalFrames, progress: Math.min(0.99, frames / totalFrames) })
          .returning({ deletedAt: renders.deletedAt })
          .then(([now]) => now?.deletedAt && stop.abort())
          .catch((err) => console.error("[progress]", err));
      },
    });
    const [done] = await update({
      status: "done",
      progress: 1,
      framesDone: out.frames,
      framesTotal: out.frames,
      params: out.params,
      hook: out.hook,
      filePath: out.file,
      fileBytes: out.fileBytes,
      durationSeconds: out.seconds,
      finishTime: out.finishTime,
      eventCounts: out.eventCounts,
      renderSeconds: out.renderSeconds,
      completedAt: new Date(),
    }).returning();
    if (done?.deletedAt) await purgeRender(done, true); // deleted in the last moments
  } catch (err) {
    if (stop.signal.aborted) {
      await purgeRender({ ...row, status: "failed" });
      console.log(`[${row.id.slice(0, 8)}] Deleted while rendering, stopped.`);
      return;
    }
    await update({ status: "failed", error: err instanceof Error ? err.message : String(err), completedAt: new Date() });
    throw err;
  }
}

// A single worker runs at a time, so anything still "rendering" was cut off by a previous stop.
// pg-boss retries the job once it expires; until then the dashboard shows why it stalled.
await db()
  .update(renders)
  .set({ status: "failed", error: "The worker stopped during this render." })
  .where(eq(renders.status, "rendering"));
await db().update(posts).set({ status: "failed", error: "The worker stopped during this upload." }).where(eq(posts.status, "uploading"));

/** Uploads one post and records its URL (or the error) for the dashboard. */
async function runPublish({ postId, privacy }: PublishJob): Promise<void> {
  const [row] = await db()
    .select({ post: posts, filePath: renders.filePath })
    .from(posts)
    .innerJoin(renders, eq(posts.renderId, renders.id))
    .where(eq(posts.id, postId));
  if (!row) return; // deleted while it waited in the queue
  if (row.post.status === "published") return;
  if (!row.filePath) throw new Error("The render has no video file yet");
  const update = (values: Partial<typeof posts.$inferInsert>) => db().update(posts).set(values).where(eq(posts.id, postId));

  await update({ status: "uploading", error: null });
  try {
    if (row.post.platform !== "youtube") throw new Error(`Publishing to ${row.post.platform} is not built yet`);
    const { id, url } = await uploadToYouTube({
      filePath: row.filePath,
      title: row.post.title,
      description: row.post.description ?? undefined,
      privacy,
    });
    await update({ status: "published", remoteId: id, url, publishedAt: new Date() });
    console.log(`[publish] ${row.post.platform}: ${url}`);
  } catch (err) {
    await update({ status: "failed", error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

/** Tells the dashboard this worker is running. */
const checkIn = () =>
  db()
    .insert(workers)
    .values({ id: "main", seenAt: new Date() })
    .onConflictDoUpdate({ target: workers.id, set: { seenAt: new Date() } })
    .then(() => {}, (err) => console.error("[check-in]", err));

const sims = await syncCatalog();
await purgeDeleted();
console.log(`Simulations available: ${sims.join(", ") || "none"}`);
const q = await queue("worker");
// One render at a time: each one already uses the whole GPU and encoder.
await q.work<RenderJob>(QUEUES.render, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => {
  await runRender(job.data.renderId);
});
await q.work<PublishJob>(QUEUES.publish, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => {
  await runPublish(job.data);
});
await q.work(QUEUES.cleanup, { localConcurrency: 1, pollingIntervalSeconds: 10 }, purgeDeleted);
// The hosted dashboard does the same check, and each post is only measured when it is due.
await q.schedule(QUEUES.metrics, "5 * * * *");
await q.work(QUEUES.metrics, { localConcurrency: 1, pollingIntervalSeconds: 60 }, async () => {
  const n = await collectMetrics();
  if (n > 0) console.log(`[metrics] ${n} snapshot${n === 1 ? "" : "s"}`);
});
await checkIn();
const checkInTimer = setInterval(checkIn, CHECK_IN_SECONDS * 1000);
console.log("Worker ready. Waiting for render, publish and metrics jobs (Ctrl+C to stop).");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    console.log("Stopping worker...");
    clearInterval(checkInTimer);
    await db().delete(workers).catch(() => {});
    await q.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  });
}

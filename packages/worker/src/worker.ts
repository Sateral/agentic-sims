import { eq } from "drizzle-orm";
import { db, renders } from "@reels/db";
import { getSimulation, pickSeed, renderVideo, scanSeeds } from "@reels/renderer";
import { syncCatalog } from "./catalog";
import { QUEUES, queue, type RenderJob } from "./queue";

/** Picks a seed whose ending lands between 25 and 55 s (milliseconds of headless simulation). */
async function autoSeed(sim: string, params: Record<string, unknown>): Promise<number> {
  const { def } = await getSimulation(sim);
  const from = Math.floor(Math.random() * 1e6);
  const hit = pickSeed(scanSeeds(def, from, 500, params), 25, 55);
  if (!hit) throw new Error(`No seed in ${from}..${from + 500} finishes between 25 and 55 s with these parameters`);
  return hit.seed;
}

/** Renders one queued video, keeping its row's status and progress current for the dashboard. */
async function runRender(renderId: string): Promise<void> {
  const [row] = await db().select().from(renders).where(eq(renders.id, renderId));
  if (!row) throw new Error(`Render ${renderId} not found`);
  // A job can run twice (an expired job retried after a manual retry); never redo finished work.
  if (row.status === "done") return;
  const update = (values: Partial<typeof renders.$inferInsert>) =>
    db().update(renders).set(values).where(eq(renders.id, renderId));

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
      onProgress: ({ frames, totalFrames }) => {
        // Fire and forget: a slow write must never stall frame capture.
        update({ framesDone: frames, framesTotal: totalFrames, progress: Math.min(0.99, frames / totalFrames) }).catch(
          (err) => console.error("[progress]", err),
        );
      },
    });
    await update({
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
    });
  } catch (err) {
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

const sims = await syncCatalog();
console.log(`Simulations available: ${sims.join(", ") || "none"}`);
const q = await queue("worker");
// One render at a time: each one already uses the whole GPU and encoder.
await q.work<RenderJob>(QUEUES.render, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => {
  await runRender(job.data.renderId);
});
console.log("Worker ready. Waiting for render jobs (Ctrl+C to stop).");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    console.log("Stopping worker...");
    await q.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  });
}

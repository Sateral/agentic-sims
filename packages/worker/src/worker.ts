import { eq } from "drizzle-orm";
import { db, renders } from "@reels/db";
import { renderVideo } from "@reels/renderer";
import { QUEUES, queue, type RenderJob } from "./queue";

/** Renders one queued video, keeping its row's status and progress current for the dashboard. */
async function runRender(renderId: string): Promise<void> {
  const [row] = await db().select().from(renders).where(eq(renders.id, renderId));
  if (!row) throw new Error(`Render ${renderId} not found`);
  const update = (values: Partial<typeof renders.$inferInsert>) =>
    db().update(renders).set(values).where(eq(renders.id, renderId));

  await update({ status: "rendering", startedAt: new Date(), progress: 0, framesDone: 0, error: null });
  try {
    const out = await renderVideo({
      sim: row.sim,
      seed: row.seed,
      params: row.overrides,
      fileName: `${row.sim}-seed${row.seed}-${row.id.slice(0, 8)}.mp4`,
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

const q = await queue();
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

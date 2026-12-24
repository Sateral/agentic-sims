import { eq, sql } from "drizzle-orm";
import { db, renders, workers } from "@reels/db";
import { closeQueue, queue, RENDER_QUEUE, type RenderJob } from "./queue";
import { storage } from "./storage";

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

/** Hands queued renders to `render`, one at a time, until the returned function is called. */
export async function runWorker(render: (renderId: string) => Promise<void>): Promise<() => Promise<void>> {
  storage(); // stops here when it is not set up, rather than failing every render that waits

  // A single worker runs at a time, so anything still under way was cut off by a previous stop.
  await db().update(renders).set({ status: "failed", error: "The worker stopped during this render." }).where(eq(renders.status, "rendering"));

  const q = await queue("worker");
  // One render at a time: each one already uses the whole GPU and encoder.
  await q.work<RenderJob>(RENDER_QUEUE, { localConcurrency: 1, pollingIntervalSeconds: 5 }, async ([job]) => render(job.data.renderId));

  await checkIn();
  const timer = setInterval(checkIn, CHECK_IN_SECONDS * 1000);
  return async () => {
    clearInterval(timer);
    await db().delete(workers).catch(() => {});
    await q.stop({ graceful: true, timeout: 30_000 });
  };
}

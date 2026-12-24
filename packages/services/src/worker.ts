import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { WorkerAnswers, WorkerRequest } from "@reels/core/worker-api";
import { db, renders, workers } from "@reels/db";
import { Refused } from "./refused";
import { cleanUp, storageProblem } from "./storage";

/** How long a render stays with a worker that says nothing. Workers report every few seconds. */
const LEASE = sql`now() + interval '2 minutes'`;
/** A render that silenced its worker this often is the likely cause, so it is not handed out again. */
const MAX_ATTEMPTS = 3;
/** Longer than an idle worker waits between two calls. */
const OFFLINE_AFTER_SECONDS = 75;

export interface WorkerStatus {
  online: boolean;
  /** Version of each simulation's code there. */
  versions: Record<string, string>;
}

export async function workerStatus(): Promise<WorkerStatus> {
  const [row] = await db()
    .select({ versions: workers.versions, age: sql<number>`extract(epoch from now() - ${workers.seenAt})`.mapWith(Number) })
    .from(workers);
  return { online: row !== undefined && row.age < OFFLINE_AFTER_SECONDS, versions: row?.versions ?? {} };
}

/** Remembers that the worker called. */
async function seen(versions?: Record<string, string>): Promise<void> {
  const now = { seenAt: new Date(), ...(versions && { versions }) };
  await db().insert(workers).values({ id: "main", ...now }).onConflictDoUpdate({ target: workers.id, set: now });
}

/**
 * Hands the oldest waiting render to a worker, or null when there is none it can make. It only gets renders made for
 * the simulation code it has, as other code would give a different video. A render counts as waiting again when the
 * worker that had it went silent.
 */
export async function claimRender({ versions }: WorkerRequest<"claim">): Promise<WorkerAnswers["claim"]> {
  await seen(versions);
  const silent = and(eq(renders.status, "rendering"), lt(renders.leaseUntil, sql`now()`));
  await db()
    .update(renders)
    .set({ status: "failed", error: `The worker stopped ${MAX_ATTEMPTS} times during this render.`, completedAt: new Date() })
    .where(and(silent, sql`${renders.attempts} >= ${MAX_ATTEMPTS}`));
  if (await storageProblem()) return null; // the render's page says why it waits

  const next = db()
    .select({ id: renders.id })
    .from(renders)
    .where(and(inArray(renders.engineVersion, Object.values(versions)), isNull(renders.deletedAt), or(eq(renders.status, "queued"), silent)))
    .orderBy(asc(renders.createdAt))
    .limit(1)
    .for("update", { skipLocked: true }); // two workers asking at once get different renders
  const lease = randomUUID();
  const [row] = await db()
    .update(renders)
    .set({
      status: "rendering",
      attempts: sql`${renders.attempts} + 1`,
      leaseId: lease,
      leaseUntil: LEASE,
      startedAt: new Date(),
      progress: 0,
      framesDone: 0,
      error: null,
    })
    .where(eq(renders.id, sql`(${next})`))
    .returning({ id: renders.id, sim: renders.sim, seed: renders.seed, params: renders.params, hook: renders.hook });
  if (!row) return null;
  // Rows with an engine version always have a full recipe.
  return { lease, id: row.id, recipe: { sim: row.sim, seed: row.seed!, params: row.params!, hook: row.hook ?? "" } };
}

/** Records progress and keeps the render with this worker. */
export async function reportProgress({ lease, frames, totalFrames }: WorkerRequest<"progress">): Promise<WorkerAnswers["progress"]> {
  await seen();
  const [row] = await db()
    .update(renders)
    .set({ leaseUntil: LEASE, framesDone: frames, framesTotal: totalFrames, progress: Math.min(0.99, frames / totalFrames) })
    .where(and(eq(renders.leaseId, lease), eq(renders.status, "rendering")))
    .returning({ deletedAt: renders.deletedAt });
  return { stop: !row || row.deletedAt !== null };
}

/** Marks a render as done. Its video must be in storage already (see `uploadLink`). Reporting it twice does no harm. */
export async function finishRender({ lease, thumbnail, timeline, ...report }: WorkerRequest<"done">): Promise<void> {
  const [row] = await db()
    .update(renders)
    .set({
      status: "done",
      progress: 1,
      framesDone: report.frames,
      framesTotal: report.frames,
      durationSeconds: report.seconds,
      finishTime: report.finishTime,
      renderSeconds: report.renderSeconds,
      thumbnail: Buffer.from(thumbnail, "base64"),
      timeline,
      eventCounts: Object.fromEntries(Object.entries(timeline).map(([type, times]) => [type, times.length])),
      completedAt: new Date(),
    })
    .where(and(eq(renders.leaseId, lease), inArray(renders.status, ["rendering", "done"])))
    .returning({ deletedAt: renders.deletedAt });
  if (!row) throw new Refused("This render is no longer yours.");
  if (row.deletedAt) await cleanUp(); // deleted in the last moments
}

/** Takes a render back from its worker. */
export async function failRender({ lease, error, again }: WorkerRequest<"fail">): Promise<void> {
  await db()
    .update(renders)
    .set(
      again
        ? { status: "queued", attempts: sql`${renders.attempts} - 1`, progress: 0, framesDone: 0 }
        : { status: "failed", error, completedAt: new Date() },
    )
    .where(and(eq(renders.leaseId, lease), eq(renders.status, "rendering")));
  await cleanUp();
}

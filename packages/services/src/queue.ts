import { PgBoss } from "pg-boss";
import { databaseUrl, type Privacy } from "@reels/db";

export const QUEUES = { render: "render", publish: "publish", metrics: "metrics", cleanup: "cleanup" } as const;

export interface RenderJob {
  renderId: string;
}

export interface PublishJob {
  postId: string;
  /** Only read by workers from before `posts.privacy`, which would otherwise publish publicly. Goes away with step 3. */
  privacy: Privacy;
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

/** Closes the queue connection, so a script can exit. */
export async function closeQueue(): Promise<void> {
  await (await boss)?.stop({ graceful: false });
  boss = undefined;
}

export async function sendRenderJob(renderId: string): Promise<void> {
  await (await queue()).send(QUEUES.render, { renderId } satisfies RenderJob, {
    retryLimit: 1,
    expireInSeconds: 60 * 60,
    retentionSeconds: WAIT_FOR_WORKER,
  });
}

/** Never retried on its own: after a failure nobody knows whether the platform already has the video. */
export async function sendPublishJob(postId: string, privacy: Privacy): Promise<void> {
  await (await queue()).send(QUEUES.publish, { postId, privacy } satisfies PublishJob, { retryLimit: 0, retentionSeconds: WAIT_FOR_WORKER });
}

export async function sendCleanupJob(): Promise<void> {
  await (await queue()).send(QUEUES.cleanup, {});
}

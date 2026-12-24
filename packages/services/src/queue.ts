import { PgBoss } from "pg-boss";
import { databaseUrl } from "@reels/db";

export const RENDER_QUEUE = "render";

export interface RenderJob {
  renderId: string;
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
    const b = new PgBoss({ connectionString: databaseUrl("direct"), max: worker ? 4 : 2, supervise: worker, schedule: false });
    b.on("error", (err) => console.error("[queue]", err));
    await b.start();
    await b.createQueue(RENDER_QUEUE);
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
  await (await queue()).send(RENDER_QUEUE, { renderId } satisfies RenderJob, {
    retryLimit: 1,
    expireInSeconds: 60 * 60,
    retentionSeconds: WAIT_FOR_WORKER,
  });
}

import { PgBoss } from "pg-boss";
import { databaseUrl, db, renders, type Render } from "@reels/db";

export const QUEUES = { render: "render" } as const;

export interface RenderJob {
  renderId: string;
}

let boss: Promise<PgBoss> | undefined;

/** Shared pg-boss instance. Uses the direct (non-pooled) URL, as the queue needs session features. */
export function queue(): Promise<PgBoss> {
  boss ??= (async () => {
    const b = new PgBoss({ connectionString: databaseUrl("direct"), max: 4 });
    b.on("error", (err) => console.error("[queue]", err));
    await b.start();
    await b.createQueue(QUEUES.render);
    return b;
  })();
  return boss;
}

export interface EnqueueRender {
  sim: string;
  /** Omit or null to let the worker pick a seed whose ending lands between 25 and 55 s. */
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
  const q = await queue();
  await q.send(QUEUES.render, { renderId: row.id } satisfies RenderJob, { retryLimit: 1, expireInSeconds: 60 * 60 });
  return row;
}

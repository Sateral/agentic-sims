import { PgBoss } from "pg-boss";
import { databaseUrl, db, renders, type Render } from "@reels/db";
import { getSimulation, pickSeed, scanSeeds } from "@reels/renderer";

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
  /** A number, or "auto" to pick a seed whose ending lands in [minFinish, maxFinish]. */
  seed?: number | "auto";
  params?: Record<string, unknown>;
  clip?: string | null;
  minFinish?: number;
  maxFinish?: number;
}

/** Records a render and queues it for the worker. Returns the new row. */
export async function enqueueRender(req: EnqueueRender): Promise<Render> {
  const { def } = await getSimulation(req.sim);
  let seed = req.seed;
  if (seed === undefined || seed === "auto") {
    const from = Math.floor(Math.random() * 1e6);
    const hit = pickSeed(scanSeeds(def, from, 500, req.params), req.minFinish ?? 25, req.maxFinish ?? 55);
    if (!hit) throw new Error(`No seed in ${from}..${from + 500} finishes in the requested window`);
    seed = hit.seed;
  }
  const [row] = await db()
    .insert(renders)
    .values({ sim: def.id, seed, overrides: req.params ?? {}, clip: req.clip ?? null })
    .returning();
  const q = await queue();
  await q.send(QUEUES.render, { renderId: row.id } satisfies RenderJob, { retryLimit: 1, expireInSeconds: 60 * 60 });
  return row;
}

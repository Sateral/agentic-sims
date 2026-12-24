import "server-only";
import { storageProblem, type RenderSummary, type WorkerStatus } from "@reels/services";
import { engineVersion, sameEngine } from "./engine";

/** What the sidebar says about the worker. */
export function workerState(worker: WorkerStatus): { label: string; tone: string } {
  if (!worker.online) return { label: "Worker is off", tone: "bg-muted-foreground/40" };
  if (!sameEngine(worker.versions)) return { label: "Worker needs an update", tone: "bg-warning" };
  return { label: "Worker is on", tone: "bg-success" };
}

/** Why a queued render has not started, and whether retrying it would help. */
export async function whyWaiting(render: Pick<RenderSummary, "sim" | "engineVersion">, worker: WorkerStatus): Promise<{ reason: string; retry?: boolean }> {
  if (render.engineVersion !== engineVersion(render.sim)) {
    return { reason: "This simulation changed after the render was queued, so the video may turn out differently now.", retry: true };
  }
  if (!worker.online) return { reason: "The worker on your PC is off. This renders once you run npm run worker." };
  if (worker.versions[render.sim] !== render.engineVersion) {
    return { reason: "The worker has older simulation code. Run git pull and npm install on its PC, then start it again." };
  }
  return { reason: (await storageProblem()) ?? "Waiting for the worker to pick it up." };
}

import { engineVersions } from "@reels/core/version";
import { discoverSimulations, renderVideo, REPO_ROOT } from "@reels/renderer";
import { abandonRender, failRender, finishRender, reportProgress, runWorker, startRender } from "@reels/services";

// Taken once, at the start, like the simulation code this process has loaded.
const versions = engineVersions(REPO_ROOT);

/** Renders one queued video, keeping its record current for the dashboard. */
async function render(renderId: string): Promise<void> {
  const recipe = await startRender(renderId, (sim) => versions[sim]);
  if (!recipe) return;
  const label = `[${recipe.id.slice(0, 8)}]`;
  const stop = new AbortController();
  try {
    const out = await renderVideo({
      sim: recipe.sim,
      seed: recipe.seed,
      params: recipe.params,
      fileName: `${recipe.sim}-seed${recipe.seed}-${recipe.id.slice(0, 8)}.mp4`,
      log: (m) => console.log(`${label} ${m}`),
      signal: stop.signal,
      onProgress: ({ frames, totalFrames }) => {
        // Fire and forget: a slow write must never stall frame capture.
        reportProgress(recipe.id, frames, totalFrames)
          .then((deleted) => deleted && stop.abort())
          .catch((err) => console.error("[progress]", err));
      },
    });
    await finishRender(recipe.id, out);
  } catch (err) {
    if (stop.signal.aborted) {
      await abandonRender(recipe.id);
      console.log(`${label} Deleted while rendering, stopped.`);
      return;
    }
    await failRender(recipe.id, err instanceof Error ? err.message : String(err));
    throw err;
  }
}

console.log(`Simulations available: ${[...(await discoverSimulations()).keys()].join(", ") || "none"}`);
const stopWorker = await runWorker(render);
console.log("Worker ready. Waiting for render, publish and metrics jobs (Ctrl+C to stop).");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    console.log("Stopping worker...");
    await stopWorker();
    process.exit(0);
  });
}

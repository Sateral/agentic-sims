import { rmSync } from "node:fs";
import type { WorkerAnswers } from "@reels/core/worker-api";
import { renderVideo, type RenderOutput } from "@reels/renderer";
import type { Dashboard } from "./dashboard";
import { upload } from "./upload";

/** How often the dashboard hears that a render is still going. It gives the render away after 2 silent minutes. */
const REPORT_MS = 5000;
/** For calls that would waste a finished video if they were lost: about a minute of trying. */
const PATIENT = 7;

/** Makes one video and hands it over. Nothing stays on this machine. `stopping` ends it early and gives it back. */
export async function work(job: NonNullable<WorkerAnswers["claim"]>, dashboard: Dashboard, stopping: AbortSignal): Promise<void> {
  const { lease, id, recipe } = job;
  const log = (m: string) => console.log(`[${id.slice(0, 8)}] ${m}`);
  const gone = new AbortController(); // the dashboard no longer wants this render from us
  const progress = { frames: 0, totalFrames: 1 };
  // On a timer rather than with the frames, as adding sound and uploading take time too.
  const timer = setInterval(() => {
    dashboard("progress", { lease, ...progress })
      .then(({ stop }) => stop && gone.abort())
      .catch((err) => log(`Could not report progress: ${err.message}`));
  }, REPORT_MS);

  let out: RenderOutput | undefined;
  try {
    out = await renderVideo({
      ...recipe,
      fileName: `${recipe.sim}-seed${recipe.seed}-${id.slice(0, 8)}.mp4`,
      log,
      signal: AbortSignal.any([gone.signal, stopping]),
      onProgress: ({ frames, totalFrames }) => Object.assign(progress, { frames, totalFrames }),
    });
    await upload(out.file, await dashboard("upload", { lease, bytes: out.fileBytes }, PATIENT));
    const { frames, seconds, finishTime, renderSeconds, timeline, thumbnail } = out;
    await dashboard("done", { lease, frames, seconds, finishTime, renderSeconds, timeline, thumbnail: thumbnail.toString("base64") }, PATIENT);
    log("Done and stored.");
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log(gone.signal.aborted ? "No longer wanted, stopped." : stopping.aborted ? "Stopped, and back in the queue." : `Failed: ${error}`);
    await dashboard("fail", { lease, error, again: stopping.aborted && !gone.signal.aborted }, stopping.aborted ? 1 : PATIENT);
  } finally {
    clearInterval(timer);
    for (const file of out ? [out.file, out.manifest] : []) rmSync(file, { force: true });
  }
}

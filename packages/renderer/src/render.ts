import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { resolveVideo, SimRun, timelineOf } from "@reels/core";
import { INSTRUMENTS_FILE, loadInstruments, mixEvents, SAMPLE_RATE } from "@reels/audio";
import { decodeWav, encodeWav } from "@reels/audio/wav";
import { capture, type CaptureOptions } from "./capture";
import { getSimulation, REPO_ROOT } from "./discover";
import { runFfmpeg } from "./ffmpeg";

export interface RenderOptions extends CaptureOptions {
  outDir?: string;
  /** Name of the final video; defaults to <sim>-seed<N>.mp4. */
  fileName?: string;
  log?: (msg: string) => void;
}

export interface RenderOutput {
  file: string;
  fileBytes: number;
  params: Record<string, unknown>;
  hook: string;
  /** When each kind of event happened, in seconds. */
  timeline: Record<string, number[]>;
  manifest: string;
  /** A small JPEG of one frame. */
  thumbnail: Buffer;
  frames: number;
  seconds: number;
  finishTime: number | null;
  renderSeconds: number;
}

/** Makes one video: the picture, then the sound from what happened in it, then a small picture for lists. */
export async function renderVideo(opts: RenderOptions): Promise<RenderOutput> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const started = Date.now();
  const { def, dir: simDir } = await getSimulation(opts.sim);
  const video = resolveVideo(def, opts.video);
  const outDir = resolve(opts.outDir ?? join(REPO_ROOT, "out", def.id));
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, opts.fileName ?? `${def.id}-seed${opts.seed}.mp4`);
  const manifest = file.replace(/\.mp4$/, ".json");

  const work = mkdtempSync(join(tmpdir(), `reels-${def.id}-`));
  const [silentVideo, audioFile, thumbnailFile] = ["video.mp4", "audio.wav", "thumbnail.jpg"].map((name) => join(work, name));
  try {
    // The simulation is deterministic, so a quick run without drawing gives the exact frame count up front.
    const expectedFrames = new SimRun(def, { seed: opts.seed, params: opts.params, video: opts.video }).runToEnd().frame + 1;
    const { frames, events, params, hook, finishTime } = await capture(opts, video, expectedFrames, silentVideo, log);
    if (frames !== expectedFrames) {
      log(`  warning: browser run took ${frames} frames but the headless run predicted ${expectedFrames}; the simulation may not be deterministic`);
    }

    const seconds = frames / video.fps;
    loadInstruments(readFileSync(INSTRUMENTS_FILE));
    const audio = mixEvents({
      events,
      sounds: def.sounds ?? {},
      params,
      durationSeconds: seconds,
      loadFile: (f) => decodeWav(readFileSync(resolve(simDir, f)), SAMPLE_RATE),
    });
    writeFileSync(audioFile, encodeWav(audio, SAMPLE_RATE));
    await runFfmpeg(["-y", "-i", silentVideo, "-i", audioFile, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", file]).done;
    await runFfmpeg(["-y", "-ss", String(Math.min(2, seconds / 2)), "-i", file, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", thumbnailFile]).done;

    const timeline = timelineOf(events);
    const renderSeconds = (Date.now() - started) / 1000;
    const about = { sim: def.id, seed: opts.seed, hook, params, video, frames, seconds, finishTime, timeline, renderSeconds, createdAt: new Date().toISOString() };
    writeFileSync(manifest, JSON.stringify(about, null, 2));
    return {
      file, fileBytes: statSync(file).size, params, hook, timeline, manifest,
      thumbnail: readFileSync(thumbnailFile), frames, seconds, finishTime, renderSeconds,
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

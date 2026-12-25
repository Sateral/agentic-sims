import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { WebSocketServer } from "ws";
import { createServer } from "vite";
import { resolveVideo, SimRun, timelineOf, type VideoSettings } from "@reels/core";
import { INSTRUMENTS_FILE, loadInstruments, mixEvents, SAMPLE_RATE } from "@reels/audio";
import { decodeWav, encodeWav } from "@reels/audio/wav";
import { getSimulation, REPO_ROOT } from "./discover";
import { runFfmpeg } from "./ffmpeg";
import type { RenderResult } from "../../player/src/render-mode";

export interface RenderOptions {
  sim: string;
  seed: number;
  params?: Record<string, unknown>;
  video?: Partial<VideoSettings>;
  /** Size of the picture relative to the video settings, default 1. Drafts use 0.5; the simulation is the same. */
  scale?: number;
  outDir?: string;
  /** x264 quality, lower is better. 17 is visually lossless for this kind of content. */
  crf?: number;
  /** x264 speed/size trade-off: ultrafast..veryslow. Default medium. */
  preset?: string;
  /**
   * Video encoder. x264 (CPU, default, best quality per MB), amf (AMD GPU),
   * nvenc (NVIDIA GPU). GPU encoders need an ffmpeg build that includes them.
   */
  encoder?: "x264" | "amf" | "nvenc";
  log?: (msg: string) => void;
  /** Called about once a second while frames are captured. */
  onProgress?: (p: { frames: number; totalFrames: number; fps: number }) => void;
  /** Stops the render: the browser and ffmpeg are closed and the promise rejects. */
  signal?: AbortSignal;
  /** Where to write the final video; defaults to out/<sim>/<sim>-seed<N>.mp4. */
  fileName?: string;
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

export async function renderVideo(opts: RenderOptions): Promise<RenderOutput> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const started = Date.now();
  const { def, dir: simDir } = await getSimulation(opts.sim);
  const video = resolveVideo(def, opts.video);
  const scale = opts.scale ?? 1;
  const size = { width: Math.round(video.width * scale), height: Math.round(video.height * scale) };
  const outDir = resolve(opts.outDir ?? join(REPO_ROOT, "out", def.id));
  mkdirSync(outDir, { recursive: true });
  const base = `${def.id}-seed${opts.seed}`;
  const work = join(tmpdir(), `reels-${base}-${process.pid}`);
  mkdirSync(work, { recursive: true });
  const silentVideo = join(work, "video.mp4");
  const audioFile = join(work, "audio.wav");
  const finalFile = join(outDir, opts.fileName ?? `${base}.mp4`);

  // 1. Serve the player page (same code as the live preview).
  const vite = await createServer({
    configFile: join(REPO_ROOT, "packages/player/vite.config.ts"),
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "error",
  });
  await vite.listen();
  const pageUrl = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}/?mode=render`;

  // 2. Socket that receives raw frames and feeds ffmpeg.
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise<void>((r) => wss.once("listening", () => r()));
  const socketUrl = `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;

  const encoder = runFfmpeg(
    [
      "-y",
      "-f", "rawvideo",
      "-pix_fmt", "rgba",
      "-s", `${size.width}x${size.height}`,
      "-r", String(video.fps),
      "-i", "pipe:0",
      "-vf", "vflip", // readPixels returns rows bottom-up
      ...encoderArgs(opts),
      "-pix_fmt", "yuv420p",
      "-r", String(video.fps),
      silentVideo,
    ],
    true,
  );

  let received = 0;
  let lastLog = Date.now();
  let lastProgress = 0;
  // The simulation is deterministic, so a quick headless run gives the exact frame count up front.
  const expectedFrames = new SimRun(def, { seed: opts.seed, params: opts.params, video: opts.video }).runToEnd().frame + 1;
  wss.on("connection", (ws) => {
    ws.on("message", (data: Buffer) => {
      received++;
      const ok = encoder.stdin.write(data);
      const ack = () => ws.send("k");
      if (ok) ack();
      else encoder.stdin.once("drain", ack);
      if (opts.onProgress && Date.now() - lastProgress > 1000) {
        lastProgress = Date.now();
        opts.onProgress({ frames: received, totalFrames: expectedFrames, fps: received / ((Date.now() - started) / 1000) });
      }
      if (Date.now() - lastLog > 3000) {
        lastLog = Date.now();
        const rate = received / ((Date.now() - started) / 1000);
        log(`  frame ${received} of ${expectedFrames} (${Math.round((100 * received) / expectedFrames)}%) at ${rate.toFixed(1)} frames/s`);
      }
    });
  });

  // 3. Drive the page in headless Chromium.
  // Full Chromium in new headless mode can use the real GPU; on Windows that
  // goes through ANGLE/Direct3D. Without a GPU it falls back to SwiftShader (CPU).
  const gpuArgs = process.platform === "win32" ? ["--use-angle=d3d11"] : [];
  let browser: Browser | undefined;
  const stop = () => void browser?.close();
  opts.signal?.addEventListener("abort", stop);
  let result: RenderResult;
  try {
    browser = await chromium.launch({
      channel: "chromium",
      args: ["--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-swiftshader", ...gpuArgs],
    });
    opts.signal?.throwIfAborted();
    const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
    page.on("console", (m) => {
      if (m.type() === "error") log(`  [page] ${m.text()}`);
    });
    page.on("pageerror", (e) => log(`  [page] ${e.message}`));
    await page.goto(pageUrl);
    await page.waitForFunction(() => window.__reels?.ready, null, { timeout: 60_000 });
    const gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "no WebGL";
    });
    log(`Rendering ${def.id} seed ${opts.seed} at ${size.width}x${size.height}, ${video.fps} fps`);
    log(`  graphics: ${gpu}${/swiftshader|llvmpipe|software/i.test(gpu) ? " (software rendering, slow)" : ""}`);
    result = await page.evaluate(
      (o) => window.__reels.render(o),
      { sim: def.id, seed: opts.seed, params: opts.params, video: opts.video, scale: opts.scale, socketUrl },
    );
  } catch (err) {
    // ffmpeg is still waiting for frames (and ignores a polite stop while it does), and holds the unfinished file open.
    encoder.stdin.on("error", () => {});
    encoder.kill("SIGKILL");
    await encoder.done.catch(() => {});
    rmSync(work, { recursive: true, force: true });
    throw err;
  } finally {
    opts.signal?.removeEventListener("abort", stop);
    await browser?.close();
    wss.close();
    await vite.close();
  }
  encoder.stdin.end();
  await encoder.done;
  const per = (ms: number) => (ms / Math.max(1, result.frames)).toFixed(1);
  log(`  per frame: draw ${per(result.timing.draw)} ms, readback ${per(result.timing.read)} ms, waiting on encoder ${per(result.timing.send)} ms`);
  if (result.frames !== expectedFrames) {
    log(`  warning: browser run took ${result.frames} frames but the headless run predicted ${expectedFrames}; the simulation may not be deterministic`);
  }
  if (received !== result.frames) throw new Error(`Frame count mismatch: page sent ${result.frames}, received ${received}`);

  // 4. Sound: the event log becomes a WAV, then gets muxed with the video.
  const seconds = result.frames / video.fps;
  loadInstruments(readFileSync(INSTRUMENTS_FILE));
  const audio = mixEvents({
    events: result.events,
    sounds: def.sounds ?? {},
    params: result.params,
    durationSeconds: seconds,
    loadFile: (f) => decodeWav(readFileSync(resolve(simDir, f)), SAMPLE_RATE),
  });
  writeFileSync(audioFile, encodeWav(audio, SAMPLE_RATE));
  await runFfmpeg([
    "-y",
    "-i", silentVideo,
    "-i", audioFile,
    "-c:v", "copy",
    "-c:a", "aac",
    "-b:a", "192k",
    "-shortest",
    "-movflags", "+faststart",
    finalFile,
  ]).done;
  const thumbnailFile = join(work, "thumbnail.jpg");
  await runFfmpeg(["-y", "-ss", String(Math.min(2, seconds / 2)), "-i", finalFile, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", thumbnailFile]).done;
  const thumbnail = readFileSync(thumbnailFile);
  rmSync(work, { recursive: true, force: true });

  const timeline = timelineOf(result.events);
  const manifest = finalFile.replace(/\.mp4$/, ".json");
  const renderSeconds = (Date.now() - started) / 1000;
  writeFileSync(
    manifest,
    JSON.stringify(
      {
        sim: def.id,
        seed: opts.seed,
        hook: result.hook,
        params: result.params,
        video: result.video,
        frames: result.frames,
        seconds,
        finishTime: result.finishTime,
        timeline,
        renderSeconds,
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  return {
    file: finalFile,
    fileBytes: statSync(finalFile).size,
    params: result.params,
    hook: result.hook,
    timeline,
    manifest,
    thumbnail,
    frames: result.frames,
    seconds,
    finishTime: result.finishTime,
    renderSeconds,
  };
}

function encoderArgs(opts: RenderOptions): string[] {
  const q = String(opts.crf ?? 17);
  switch (opts.encoder ?? "x264") {
    case "amf":
      return ["-c:v", "h264_amf", "-quality", "quality", "-rc", "cqp", "-qp_i", q, "-qp_p", q];
    case "nvenc":
      return ["-c:v", "h264_nvenc", "-preset", "p6", "-rc", "constqp", "-qp", q];
    case "x264":
      return ["-c:v", "libx264", "-preset", opts.preset ?? "medium", "-crf", q];
    default:
      throw new Error(`Unknown encoder "${opts.encoder}" (use x264, amf or nvenc)`);
  }
}

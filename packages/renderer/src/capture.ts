import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import { WebSocketServer } from "ws";
import { createServer } from "vite";
import type { VideoSettings } from "@reels/core";
import { REPO_ROOT } from "./discover";
import { runFfmpeg } from "./ffmpeg";
import type { RenderResult } from "../../player/src/render-mode";

export interface CaptureOptions {
  sim: string;
  seed: number;
  params?: Record<string, unknown>;
  /** The caption of a stored recipe. Without it, the seed picks one. */
  hook?: string;
  video?: Partial<VideoSettings>;
  /** Size of the picture relative to the video settings, default 1. Drafts use 0.5; the simulation is the same. */
  scale?: number;
  /** x264 quality, lower is better. 17 is visually lossless for this kind of content. */
  crf?: number;
  /** x264 speed/size trade-off: ultrafast..veryslow. Default medium. */
  preset?: string;
  /**
   * Video encoder. x264 (CPU, default, best quality per MB), amf (AMD GPU),
   * nvenc (NVIDIA GPU). GPU encoders need an ffmpeg build that includes them.
   */
  encoder?: "x264" | "amf" | "nvenc";
  /** Called about once a second while frames are captured. */
  onProgress?: (p: { frames: number; totalFrames: number; fps: number }) => void;
  /** Stops the render: the browser and ffmpeg are closed and the promise rejects. */
  signal?: AbortSignal;
}

/** A frame takes a second at worst, on a machine without a graphics card. After this long without one, none will come. */
const SILENCE_MS = 120_000;

/**
 * Draws every frame in headless Chromium and writes them to `file`, without sound. `video` is that of the simulation
 * with the options applied, and `totalFrames` how many frames it has.
 */
export async function capture(opts: CaptureOptions, video: VideoSettings, totalFrames: number, file: string, log: (msg: string) => void): Promise<RenderResult> {
  const started = Date.now();
  const scale = opts.scale ?? 1;
  const size = `${Math.round(video.width * scale)}x${Math.round(video.height * scale)}`;

  // The first thing that goes wrong ends the render: ffmpeg quitting, the browser going silent, or someone stopping it.
  // Otherwise the page would wait for an answer forever, and the dashboard would keep hearing that all is well.
  const trouble = new AbortController();
  const signal = AbortSignal.any([trouble.signal, ...(opts.signal ? [opts.signal] : [])]);
  const stopped = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  stopped.catch(() => {});
  const silence = setTimeout(() => trouble.abort(new Error(`No picture came for ${SILENCE_MS / 1000} seconds, so the render was stopped.`)), SILENCE_MS);

  // The player page, with the same code as the live preview.
  const vite = await createServer({
    configFile: join(REPO_ROOT, "packages/player/vite.config.ts"),
    server: { port: 0, host: "127.0.0.1" },
    logLevel: "error",
  });
  await vite.listen();
  const pageUrl = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}/?mode=render`;

  // The page sends raw frames to this socket, which feeds them to ffmpeg.
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise<void>((r) => wss.once("listening", () => r()));
  const socketUrl = `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
  const encoder = runFfmpeg(
    [
      "-y",
      "-f", "rawvideo",
      "-pix_fmt", "rgba",
      "-s", size,
      "-r", String(video.fps),
      "-i", "pipe:0",
      "-vf", "vflip", // readPixels returns rows bottom-up
      ...encoderArgs(opts),
      "-pix_fmt", "yuv420p",
      "-r", String(video.fps),
      file,
    ],
    true,
  );
  encoder.done.catch((err) => trouble.abort(err)); // says why
  encoder.stdin.on("error", () => {}); // writing to an ffmpeg that quit

  let received = 0;
  let lastLog = Date.now();
  let lastProgress = 0;
  wss.on("connection", (ws) => {
    ws.on("message", (data: Buffer) => {
      received++;
      silence.refresh();
      const ack = () => ws.send("k");
      if (encoder.stdin.write(data)) ack();
      else encoder.stdin.once("drain", ack);
      const fps = received / ((Date.now() - started) / 1000);
      if (opts.onProgress && Date.now() - lastProgress > 1000) {
        lastProgress = Date.now();
        opts.onProgress({ frames: received, totalFrames, fps });
      }
      if (Date.now() - lastLog > 3000) {
        lastLog = Date.now();
        log(`  frame ${received} of ${totalFrames} (${Math.round((100 * received) / totalFrames)}%) at ${fps.toFixed(1)} frames/s`);
      }
    });
  });

  // Full Chromium in new headless mode can use the real GPU; on Windows that
  // goes through ANGLE/Direct3D. Without a GPU it falls back to SwiftShader (CPU).
  const gpuArgs = process.platform === "win32" ? ["--use-angle=d3d11"] : [];
  const launching = chromium.launch({
    channel: "chromium",
    args: ["--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-swiftshader", ...gpuArgs],
  });
  const draw = async (): Promise<RenderResult> => {
    const page = await (await launching).newPage({ viewport: { width: 400, height: 400 } });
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
    log(`Rendering ${opts.sim} seed ${opts.seed} at ${size}, ${video.fps} fps`);
    log(`  graphics: ${gpu}${/swiftshader|llvmpipe|software/i.test(gpu) ? " (software rendering, slow)" : ""}`);
    return page.evaluate(
      (o) => window.__reels.render(o),
      { sim: opts.sim, seed: opts.seed, params: opts.params, hook: opts.hook, video: opts.video, scale: opts.scale, socketUrl },
    );
  };

  let result: RenderResult;
  try {
    signal.throwIfAborted();
    result = await Promise.race([draw(), stopped]);
    if (received !== result.frames) throw new Error(`Frame count mismatch: page sent ${result.frames}, received ${received}`);
    encoder.stdin.end();
    await encoder.done;
  } catch (err) {
    // ffmpeg is still waiting for frames (and ignores a polite stop while it does), and holds the unfinished file open.
    encoder.kill("SIGKILL");
    await encoder.done.catch(() => {});
    throw err;
  } finally {
    clearTimeout(silence);
    await launching.then((browser) => browser.close()).catch(() => {});
    wss.close();
    await vite.close();
  }

  const per = (ms: number) => (ms / Math.max(1, result.frames)).toFixed(1);
  log(`  per frame: draw ${per(result.timing.draw)} ms, readback ${per(result.timing.read)} ms, waiting on encoder ${per(result.timing.send)} ms`);
  return result;
}

function encoderArgs(opts: CaptureOptions): string[] {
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

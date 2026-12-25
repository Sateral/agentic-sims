import type { WebGLRenderer } from "pixi.js";
import type { SimEvent, VideoSettings } from "@reels/core";
import { createPlayer } from "./player";
import { simulations } from "./registry";

export interface RenderResult {
  frames: number;
  events: SimEvent[];
  finishTime: number | null;
  params: Record<string, unknown>;
  hook: string;
  video: VideoSettings;
  /** Milliseconds spent per stage, summed over all frames. */
  timing: { draw: number; read: number; send: number };
}

/**
 * Headless render: every frame is drawn, read back with readPixels and sent as
 * raw RGBA over a WebSocket to the Node renderer, which pipes it into ffmpeg.
 * Frames are produced as fast as the machine allows, never in real time, so
 * nothing is dropped.
 */
export async function renderToSocket(opts: {
  sim: string;
  seed: number;
  params?: Record<string, unknown>;
  hook?: string;
  video?: Partial<VideoSettings>;
  scale?: number;
  socketUrl: string;
}): Promise<RenderResult> {
  const def = simulations[opts.sim];
  if (!def) throw new Error(`Unknown simulation "${opts.sim}". Known: ${Object.keys(simulations).join(", ")}`);
  const player = await createPlayer(def, { seed: opts.seed, params: opts.params, hook: opts.hook, video: opts.video }, opts.scale);
  document.getElementById("stage")!.appendChild(player.app.canvas);

  const gl = (player.app.renderer as WebGLRenderer).gl;
  const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
  const socket = new WebSocket(opts.socketUrl);
  socket.binaryType = "arraybuffer";
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error("Could not connect to renderer socket"));
  });

  // Up to MAX_IN_FLIGHT frames may be on the wire before Node acknowledges.
  const MAX_IN_FLIGHT = 4;
  let inFlight = 0;
  let wake: (() => void) | null = null;
  socket.onmessage = () => {
    inFlight--;
    wake?.();
    wake = null;
  };
  const send = async (pixels: Uint8Array<ArrayBuffer>) => {
    while (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((r) => (wake = r));
    inFlight++;
    socket.send(pixels);
  };

  let frames = 0;
  const timing = { draw: 0, read: 0, send: 0 };
  const grab = async () => {
    const t0 = performance.now();
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    // Every picture after that would be black, without any other sign that something is wrong.
    if (gl.isContextLost()) throw new Error("The graphics card was reset during the render, for example because the PC went to sleep. Render it again.");
    const t1 = performance.now();
    await send(pixels);
    timing.read += t1 - t0;
    timing.send += performance.now() - t1;
    frames++;
  };

  await grab(); // frame 0
  while (!player.run.done) {
    const t = performance.now();
    player.step();
    player.draw();
    timing.draw += performance.now() - t;
    await grab();
  }
  while (inFlight > 0) await new Promise<void>((r) => (wake = r));
  socket.close();

  return {
    frames,
    events: player.run.events,
    finishTime: player.run.finishTime,
    params: player.run.params,
    hook: player.run.hook,
    video: player.run.video,
    timing,
  };
}

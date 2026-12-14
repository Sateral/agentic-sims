import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** FFMPEG_PATH wins, then the bundled ffmpeg-static binary, then ffmpeg on PATH. */
export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const bundled = require("ffmpeg-static") as string | null;
    if (bundled) return bundled;
  } catch {
    // not installed
  }
  return "ffmpeg";
}

export function runFfmpeg(args: string[], stdin = false): ChildProcessWithoutNullStreams & { done: Promise<void> } {
  const proc = spawn(ffmpegPath(), ["-hide_banner", "-loglevel", "error", ...args], {
    stdio: [stdin ? "pipe" : "ignore", "pipe", "pipe"],
  }) as ChildProcessWithoutNullStreams;
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d));
  const done = new Promise<void>((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`))));
  });
  return Object.assign(proc, { done });
}

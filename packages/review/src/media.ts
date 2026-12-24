import { spawn } from "node:child_process";
import { ffmpegPath } from "@reels/renderer";

/** Size and rate of the frames that get measured. Big enough to see a marble, small enough to be quick. */
export const GRID = { width: 108, height: 192, fps: 30 };
export const AUDIO_RATE = 24_000;

export interface VideoInfo {
  width: number;
  height: number;
  fps: number;
  seconds: number;
  hasAudio: boolean;
}

/** Small RGB frames, one after another, `GRID.fps` per second. */
export interface Frames {
  data: Buffer;
  count: number;
  width: number;
  height: number;
  fps: number;
}

function ffmpeg(args: string[], allowFailure = false): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath(), ["-hide_banner", "-nostdin", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "";
    proc.stdout.on("data", (d: Buffer) => out.push(d));
    proc.stderr.on("data", (d: Buffer) => (stderr += d));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0 || allowFailure) resolve({ stdout: Buffer.concat(out), stderr });
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim().slice(-600)}`));
    });
  });
}

/** Reads size and length from what ffmpeg prints about a file, as ffmpeg-static comes without ffprobe. */
export async function probe(file: string): Promise<VideoInfo> {
  const { stderr } = await ffmpeg(["-i", file], true);
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr);
  const video = /Stream #.*Video:.*?, (\d{2,5})x(\d{2,5})/.exec(stderr);
  if (!time || !video) throw new Error(`Cannot read ${file} as a video`);
  return {
    width: Number(video[1]),
    height: Number(video[2]),
    fps: Number(/([\d.]+) fps/.exec(stderr)?.[1] ?? 30),
    seconds: Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]),
    hasAudio: /Stream #.*Audio:/.test(stderr),
  };
}

export async function readFrames(file: string): Promise<Frames> {
  const { width, height, fps } = GRID;
  const { stdout } = await ffmpeg([
    "-loglevel", "error", "-i", file,
    "-vf", `fps=${fps},scale=${width}:${height}:flags=area`,
    "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
  ]);
  return { data: stdout, count: Math.floor(stdout.length / (width * height * 3)), width, height, fps };
}

export async function readAudio(file: string): Promise<Float32Array> {
  const { stdout } = await ffmpeg(["-loglevel", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(AUDIO_RATE), "-f", "f32le", "pipe:1"]);
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length - (stdout.length % 4)));
}

/** Loudness the way platforms measure it (EBU R128). */
export async function readLoudness(file: string): Promise<{ lufs: number; peakDb: number }> {
  const { stderr } = await ffmpeg(["-i", file, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]);
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const read = (re: RegExp) => Number(re.exec(summary)?.[1] ?? NaN);
  return { lufs: read(/I:\s+(-?[\d.]+) LUFS/), peakDb: read(/Peak:\s+(-?[\d.]+) dBFS/) };
}

/** A part of the picture, in shares of its size. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Pictures at the given times, as JPEGs `width` pixels wide, optionally of just a part of the screen. */
export async function grabStills(file: string, times: number[], width: number, area?: Area): Promise<Buffer[]> {
  const crop = area ? `crop=iw*${area.width}:ih*${area.height}:iw*${area.x}:ih*${area.y},` : "";
  const stills: Buffer[] = new Array(times.length);
  let next = 0;
  const grab = async () => {
    for (let i = next++; i < times.length; i = next++) {
      const { stdout } = await ffmpeg([
        "-loglevel", "error", "-ss", times[i].toFixed(3), "-i", file,
        "-frames:v", "1", "-vf", `${crop}scale=${width}:-2`,
        "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "pipe:1",
      ]);
      stills[i] = stdout;
    }
  };
  await Promise.all([grab(), grab(), grab(), grab()]);
  return stills;
}

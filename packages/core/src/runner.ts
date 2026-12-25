import { createRng, type Rng } from "./rng";
import type { FrameInfo, SimEvent, SimulationDefinition, VideoSettings } from "./types";

export const PHYSICS_HZ = 240;

export const DEFAULT_VIDEO: VideoSettings = {
  width: 1080,
  height: 1920,
  fps: 60,
  maxSeconds: 60,
  tailSeconds: 2.5,
};

/** Used for automatic seeds when a simulation sets no `finishWindow`. */
export const DEFAULT_FINISH_WINDOW: [number, number] = [25, 55];

export interface RunOptions {
  seed: number;
  /** Overrides applied on top of defaults and per-seed variations. */
  params?: Record<string, unknown>;
  /** The caption of a stored recipe. Without it, the seed picks one. */
  hook?: string;
  video?: Partial<VideoSettings>;
}

export function resolveVideo(def: SimulationDefinition, overrides?: Partial<VideoSettings>): VideoSettings {
  return { ...DEFAULT_VIDEO, ...def.video, ...overrides };
}

export function resolveParams<P extends Record<string, unknown>>(
  def: SimulationDefinition<P>,
  seed: number,
  overrides: Record<string, unknown> = {},
): P {
  const unknown = Object.keys(overrides).filter((key) => !(key in def.params.parse({})));
  if (unknown.length > 0) throw new Error(`${def.name} has no setting called ${unknown.join(" or ")}`);
  const varied = def.vary ? def.vary(createRng(seed, "params")) : {};
  const params = def.params.parse({ ...varied, ...overrides });
  return def.fit ? def.fit(params, new Set(Object.keys(overrides))) : params;
}

export function pickHook(def: SimulationDefinition, params: Record<string, unknown>, seed: number): string {
  const pool = typeof def.hooks === "function" ? def.hooks(params) : def.hooks ?? [];
  if (pool.length === 0) return "";
  const template = createRng(seed, "hook").pick(pool);
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? `{${key}}`));
}

/**
 * Runs a simulation frame by frame at a fixed physics rate, independent of fps,
 * so the same seed gives the same result at 30 or 60 fps.
 */
export class SimRun<P extends Record<string, unknown> = any, S = any> {
  readonly params: P;
  readonly video: VideoSettings;
  readonly hook: string;
  readonly state: S;
  readonly events: SimEvent[] = [];
  frame = 0;
  finishTime: number | null = null;
  private step = 0;
  private readonly rng: Rng;
  private readonly dt = 1 / PHYSICS_HZ;

  constructor(
    readonly def: SimulationDefinition<P, S>,
    readonly options: RunOptions,
  ) {
    this.video = resolveVideo(def, options.video);
    this.params = resolveParams(def, options.seed, options.params);
    this.hook = options.hook ?? pickHook(def, this.params, options.seed);
    this.rng = createRng(options.seed, "sim");
    this.state = def.init(this.params, {
      rng: this.rng.fork("init"),
      width: this.video.width,
      height: this.video.height,
    });
  }

  get time(): number {
    return this.frame / this.video.fps;
  }

  get maxFrames(): number {
    return Math.ceil(this.video.maxSeconds * this.video.fps);
  }

  /** True once the outro has played or the time cap is reached. */
  get done(): boolean {
    if (this.frame >= this.maxFrames) return true;
    return this.finishTime !== null && this.time >= this.finishTime + this.video.tailSeconds;
  }

  /** Advance physics to the next video frame and return what the view needs. */
  advanceFrame(): FrameInfo {
    const firstEvent = this.events.length;
    this.frame++;
    const target = Math.round((this.frame / this.video.fps) * PHYSICS_HZ);
    while (this.step < target) {
      const time = this.step * this.dt;
      this.def.step(this.state, {
        rng: this.rng,
        dt: this.dt,
        time,
        emit: (type, data) => this.events.push({ type, time, data }),
      });
      this.step++;
      if (this.finishTime === null && this.def.isFinished(this.state)) {
        this.finishTime = this.step * this.dt;
        this.events.push({ type: "finish", time: this.finishTime });
      }
    }
    return {
      frame: this.frame,
      time: this.time,
      events: this.events.slice(firstEvent),
      finished: this.finishTime !== null,
      finishTime: this.finishTime,
    };
  }

  /** Run to the end without drawing (fast; used to scan seeds and test determinism). */
  runToEnd(): this {
    while (!this.done) this.advanceFrame();
    return this;
  }
}

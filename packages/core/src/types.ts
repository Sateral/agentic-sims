import type { z } from "zod";
import type { Rng } from "./rng";

/** Something that happened in a simulation step. Drives sound and visual effects. */
export interface SimEvent {
  type: string;
  /** Seconds since the start of the simulation. */
  time: number;
  data?: Record<string, number | string | boolean>;
}

export interface VideoSettings {
  width: number;
  height: number;
  fps: number;
  /** Hard cap on video length. */
  maxSeconds: number;
  /** How long to keep rendering after `isFinished` turns true (outro). */
  tailSeconds: number;
}

export interface InitContext {
  rng: Rng;
  width: number;
  height: number;
}

export interface StepContext {
  rng: Rng;
  /** Fixed physics timestep in seconds. */
  dt: number;
  /** Seconds since start, at the beginning of this step. */
  time: number;
  emit(type: string, data?: SimEvent["data"]): void;
}

/** What the view sees for each video frame. */
export interface FrameInfo {
  frame: number;
  time: number;
  /** Events emitted since the previous frame. */
  events: SimEvent[];
  finished: boolean;
  /** Time the simulation finished, if it has. */
  finishTime: number | null;
}

/**
 * The drawing side of a simulation. `pixi` is the PixiJS module, passed in so
 * simulation logic never depends on a renderer and can run in plain Node.
 */
export interface ViewContext<P> {
  pixi: typeof import("pixi.js");
  app: import("pixi.js").Application;
  /** Container the view draws into, sized width x height. */
  stage: import("pixi.js").Container;
  width: number;
  height: number;
  params: P;
  seed: number;
  /** Seeded generator for purely visual randomness (particles, sparkles). */
  rng: Rng;
  /** Hook caption chosen for this video (drawn by the shared overlay). */
  hook: string;
}

export interface SimView<S> {
  update(state: S, frame: FrameInfo): void;
  destroy?(): void;
}

/** One contestant, as a viewer would rank them right now. */
export interface Standing {
  name: string;
  /** 0..1, higher is better, on the same scale for everyone. */
  score: number;
  out?: boolean;
  /** Colour it has in the video, so that charts match. */
  color?: number;
}

/** How loud, where and when a sound plays. */
interface Mix {
  /** 0..1, default 0.6 */
  gain?: number;
  /** -1 (left) .. 1 (right) */
  pan?: number;
  /** 0..1, how much is sent to the shared room reverb, default 0 */
  reverb?: number;
  /** Seconds after the event. */
  delay?: number;
  /** Part of the backing music, which a `hush` turns down. */
  music?: boolean;
}

/** Instruments that `@reels/audio` has recordings of, except "bell" and "sub", which go with the 808 drums and are synthesized. */
export type Instrument =
  | "honkytonk" | "pizz" | "strings" | "clarinet" | "bassoon" | "piccolo" | "trumpet" | "muted" | "trombone" | "tuba" | "horn"
  | "xylophone" | "glock" | "accordion" | "timpani"
  | "kick" | "snare" | "hat" | "crash" | "block" | "triangle" | "tambourine" | "castanets" | "bassdrum" | "orchsnare" | "cymbal"
  | "kick808" | "snare808" | "clap808" | "hat808" | "openhat808" | "bell" | "sub";

/** A sound to play for one event. A `preset` is synthesized, an `instrument` was recorded. */
export type SoundCue =
  | (Mix & {
      preset:
        | "pluck" | "marimba" | "pop" | "shatter" | "chime" | "kick" | "whoosh"
        | "pad" | "bass" | "keys" | "hat" | "snap"
        | "voice" | "meow" | "kazoo" | "tuba" | "trombone" | "recorder" | "accordion"
        | "honk" | "boing" | "slide" | "wood" | "splash" | "beep"
        | "boom" | "bang" | "pump" | "laser" | "charge" | "siren" | "crackle";
      /** MIDI note number (60 = middle C). Ignored by unpitched presets. */
      note?: number;
      /** How long to hold the note, for instruments that can: everything from "voice" to "accordion", "slide", and the weapons but "bang" and "pump". */
      seconds?: number;
      /** What a "voice" sings, one syllable such as "doo". See `SYLLABLES` in `@reels/audio`. */
      say?: string;
    })
  | (Mix & { file: string })
  /** Drums ignore `note`. Without `seconds` a note rings out. */
  | (Mix & { instrument: Instrument; note?: number; seconds?: number })
  /** Not a sound: the backing music drops out for this many seconds, so that a joke or a hit lands. */
  | { hush: number };

/** Maps one event to a sound. `index` counts events of this type so far (0-based), `params` are the video's settings. */
export type SoundRule =
  | SoundCue
  | ((event: SimEvent, index: number, params: Record<string, unknown>) => SoundCue | SoundCue[] | null);

export interface SimulationDefinition<P extends Record<string, unknown> = any, S = any> {
  id: string;
  name: string;
  description?: string;
  /** Zod schema with defaults for every field: `schema.parse({})` must succeed. */
  params: z.ZodType<P>;
  /** Random variations applied per seed before user overrides. */
  vary?(rng: Rng): Partial<P>;
  /**
   * For parameters that depend on each other: returns `params` with the ones not in `keep`
   * changed as little as needed to work together. Leaves params that already work alone, and
   * throws only when the kept ones contradict each other. Any single kept value must be possible.
   */
  fit?(params: P, keep: ReadonlySet<string>): P;
  /** A number to try other values of when no seed ends inside the finish window. */
  pace?: { param: string; values: number[] };
  video?: Partial<VideoSettings>;
  init(params: P, ctx: InitContext): S;
  step(state: S, ctx: StepContext): void;
  isFinished(state: S): boolean;
  view(ctx: ViewContext<P>): SimView<S>;
  sounds?: Record<string, SoundRule>;
  /**
   * Who is winning right now. Used to skip dull seeds (see `casting`), and by `npm run review` to find lead
   * changes, dull stretches and the moment the result is settled. With a single goal and no rivals, return one entry with the progress so far.
   */
  standings?(state: S): Standing[];
  /** Automatic seeds must finish between these times, in seconds. Default 25 to 55. */
  finishWindow?: [min: number, max: number];
  /**
   * Automatic seeds are left to chance, but a run whose drama (0 to 1, judged by `standings`) is below `dull`
   * is skipped for the next one. Set it at about the worst tenth of runs, so that everything else stays luck.
   * `keep` names parameters that a skip must not change. Without that, a kind of video that is dull more
   * often would become rarer.
   */
  casting?: { dull: number; keep?: string[] };
  /** Set when the view draws `ctx.hook` itself; the shared caption is then left out. */
  ownsHook?: boolean;
  /** Caption pool; `{name}` placeholders are filled from params. */
  hooks?: string[] | ((params: P) => string[]);
}

/** Identity helper that gives full type inference when writing a simulation. */
export function defineSimulation<P extends Record<string, unknown>, S>(
  def: SimulationDefinition<P, S>,
): SimulationDefinition<P, S> {
  return def;
}

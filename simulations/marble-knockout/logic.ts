import { z } from "zod";
import { look, type InitContext, type Rng, type StepContext } from "@reels/core";
import { getTune, music, pickBand, TUNE_NAMES, type Tune, type TuneId } from "@reels/tunes";
import { biggestSize, mostPosts, RADIUS, RELEASE, scatterPosts, TEETH, type Post } from "./course";
import { collide, move, type Body } from "./physics";

const TUNES = ["frere", "row", "canon", "cancan", "mountain", "tell", "ode", "original"] as const satisfies TuneId[];

export const params = z.object({
  /** "original" writes a new melody for every seed. */
  tune: z.enum(TUNES).default("original").meta({ title: "Tune", labels: TUNE_NAMES }),
  music,
  marbles: z.number().int().min(2).max(4).default(4).meta({ title: "Marbles", description: "All but one are knocked out." }),
  posts: z.number().int().min(50).max(95).default(70).meta({
    title: "Number of posts",
    step: 5,
    description: "About how many are on screen at once. Fewer posts mean longer falls and fewer notes.",
  }),
  postSize: z.number().int().min(60).max(175).default(100).meta({
    title: "Post size",
    unit: "%",
    step: 5,
    description: "Bigger posts leave space for fewer of them.",
  }),
  transpose: z.number().int().min(-5).max(5).default(0).meta({ title: "Pitch", description: "Semitones up or down." }),
  /** 0..1; the colour drifts from there. */
  color: z.number().min(0).max(1).default(0).meta({ title: "Starting colour" }),
  look,
});
export type Params = z.infer<typeof params>;

export function vary(rng: Rng): Partial<Params> {
  return {
    tune: rng.pick(TUNES),
    transpose: rng.int(-3, 2),
    color: rng.next(),
    music: pickBand(rng),
  };
}

/** Many posts and big posts do not fit together, as marbles would get stuck between them. */
export function fit(p: Params, keep: ReadonlySet<string>): Params {
  const most = mostPosts(p.postSize / 100);
  if (p.posts <= most) return p;
  if (!keep.has("posts")) return { ...p, posts: most };
  if (!keep.has("postSize")) return { ...p, postSize: Math.floor(biggestSize(p.posts) * 100) };
  throw new Error(`Only ${most} posts of this size fit; use fewer or smaller ones`);
}

/** Seconds before the marbles are let go. */
const HOLD = 0.3;
/** Impacts softer than this (pixels per second) make no sound. */
const QUIET = 90;
/** The teeth keep the leader this far down the screen. They close in over time, so every race ends. */
const LEAD_START = 1300;
const LEAD_END = 560;
const CLOSING_SECONDS = 45;
/** Slowest the teeth ever move, in pixels per second. */
const CREEP = 70;
/** Notes the last marble still has to play. */
const ENDING = 6;
/** Seconds between the notes of the closing run. */
const RUN = 0.08;

export interface Marble extends Body {
  out: boolean;
  /** Last post it touched, so that rolling off a post is one note and not many. */
  post: number;
  postAt: number;
}

export interface State {
  tune: Tune;
  width: number;
  posts: Post[];
  /** Course coordinates: subtract `scroll` for the screen. */
  marbles: Marble[];
  scroll: number;
  scrollSpeed: number;
  /** Next note of the melody, and the chord under it. */
  note: number;
  chord: number;
  /** For each note, the index of its chord. */
  chordOf: number[];
  /** The last marble left, or -1 while the race is on. */
  winner: number;
  /** Time the winner played the last note, or -1. */
  wonAt: number;
  run: number[];
  runs: number;
}

export function init(p: Params, { rng, width }: InitContext): State {
  const tune = getTune(p.tune, p.transpose, rng.fork("tune"));
  const drop = rng.fork("drop");
  const [a, b, c] = tune.chords[0].pad;
  return {
    tune,
    width,
    posts: scatterPosts(width, RELEASE + 170, 40000, p.posts, p.postSize / 100, rng.fork("posts")),
    marbles: Array.from({ length: p.marbles }, (_, i) => ({
      x: (width * (i + 0.5)) / p.marbles + drop.range(-40, 40),
      y: RELEASE,
      vx: 0,
      vy: 0,
      out: false,
      post: -1,
      postAt: -1,
    })),
    scroll: 0,
    scrollSpeed: 0,
    note: 0,
    chord: -1,
    chordOf: chordPerNote(tune),
    winner: -1,
    wonAt: -1,
    run: [a, b, c, a + 12, b + 12, c + 12, a + 24],
    runs: 0,
  };
}

function chordPerNote(tune: Tune): number[] {
  const starts: number[] = [];
  const beats = tune.notes.reduce((sum, n) => sum + n.beats, 0);
  for (let at = 0; at < beats; ) {
    const chord = tune.chords[starts.length % tune.chords.length];
    starts.push(at);
    at += chord.beats;
  }
  let beat = 0;
  return tune.notes.map((n) => {
    const chord = starts.findLastIndex((at) => at <= beat);
    beat += n.beats;
    return chord % tune.chords.length;
  });
}

export function step(s: State, { dt, time, rng, emit }: StepContext): void {
  if (time < HOLD) return;
  const racing = s.marbles.filter((m) => !m.out);
  const leader = racing.reduce((a, b) => (b.y > a.y ? b : a));
  const knockedOut = s.marbles.length - racing.length;

  for (const m of racing) {
    move(m, s.posts, s.width, dt, (post, speed) => {
      const again = m.post === post && time - m.postAt < 0.12;
      m.post = post;
      m.postAt = time;
      if (again || speed < QUIET || s.wonAt >= 0) return;
      const chord = s.tune.chords[Math.max(0, s.chord)];
      const hit = { marble: s.marbles.indexOf(m), post, x: m.x, force: Math.min(1, speed / 700), knockedOut };
      if (m !== leader) {
        emit("note", { ...hit, lead: false, pitch: rng.pick(chord.pad) });
        return;
      }
      // The marble in front plays the tune, one note per bounce, whenever its bounces come.
      if (s.chordOf[s.note] !== s.chord) {
        s.chord = s.chordOf[s.note];
        const { bass, pad } = s.tune.chords[s.chord];
        emit("chord", { bass, pad: pad.join(","), seconds: 2 });
      }
      emit("note", { ...hit, lead: true, pitch: s.tune.notes[s.note].pitch });
      s.note++;
      if (s.note === s.tune.notes.length) {
        s.note = 0;
        if (s.winner >= 0) {
          s.wonAt = time;
          emit("win", { marble: s.winner });
        }
      }
    });
  }
  for (let i = 0; i < racing.length; i++) {
    for (let j = i + 1; j < racing.length; j++) {
      const speed = collide(racing[i], racing[j]);
      if (speed > QUIET) emit("clack", { x: racing[i].x, force: Math.min(1, speed / 700) });
    }
  }

  if (s.wonAt < 0) {
    follow(s, leader.y, time, dt);
    for (const m of racing) {
      if (s.winner >= 0 || m.y - s.scroll > TEETH + RADIUS * 0.5) continue;
      m.out = true;
      const { bass } = s.tune.chords[Math.max(0, s.chord)];
      emit("out", { marble: s.marbles.indexOf(m), x: m.x, bass });
      const left = s.marbles.filter((o) => !o.out);
      if (left.length === 1) {
        // Skip to the last notes of the tune, which are the winner's to play.
        s.winner = s.marbles.indexOf(left[0]);
        s.note = Math.max(0, s.tune.notes.length - ENDING);
      }
    }
  } else {
    s.scroll += s.scrollSpeed * Math.exp(-(time - s.wonAt) / 0.25) * dt;
    if (s.runs < s.run.length && time >= s.wonAt + 0.45 + s.runs * RUN) {
      emit("run", { pitch: s.run[s.runs], last: s.runs === s.run.length - 1 });
      s.runs++;
    }
  }
}

/** Moves the view, and the teeth with it, smoothly after the marble in front. It never goes back up. */
function follow(s: State, leaderY: number, time: number, dt: number): void {
  const closing = Math.min(1, time / CLOSING_SECONDS);
  const goal = leaderY - (LEAD_START + (LEAD_END - LEAD_START) * closing);
  const PULL = 2.2;
  s.scrollSpeed += (PULL * PULL * (goal - s.scroll) - 2 * PULL * s.scrollSpeed) * dt;
  s.scrollSpeed = Math.max(CREEP, s.scrollSpeed);
  s.scroll += s.scrollSpeed * dt;
}

export function isFinished(s: State): boolean {
  return s.runs === s.run.length;
}

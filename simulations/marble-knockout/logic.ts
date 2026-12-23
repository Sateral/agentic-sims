import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";
import { getTune, type Tune } from "../marble-round/tunes";
import { along, buildCourse, DROP, scrollAt, SCROLL, type Course } from "./course";
import { BEAT, planRace, type Plan } from "./race";

export const params = z.object({
  /** "original" writes a new melody for every seed. */
  tune: z.enum(["frere", "row", "canon", "original"]).default("original").meta({
    title: "Tune",
    labels: { frere: "Frère Jacques", row: "Row, Row, Row Your Boat", canon: "Pachelbel's Canon", original: "New melody" },
  }),
  marbles: z.number().int().min(2).max(4).default(4).meta({ title: "Marbles", description: "All but one are knocked out." }),
  transpose: z.number().int().min(-5).max(5).default(0).meta({ title: "Pitch", description: "Semitones up or down." }),
  /** 0..1; the colour drifts from there. */
  color: z.number().min(0).max(1).default(0).meta({ title: "Starting colour" }),
});
export type Params = z.infer<typeof params>;

export function vary(rng: Rng): Partial<Params> {
  return {
    tune: rng.pick(["frere", "row", "canon", "original", "original"] as const),
    transpose: rng.int(-3, 2),
    color: rng.next(),
  };
}

/** Seconds before the marbles are let go. */
const HOLD = 0.3;
/** Time of the first note. */
export const FIRST_NOTE = HOLD + DROP;
/** Seconds between the notes of the closing run. */
const RUN = 0.08;

export interface State extends Course {
  plan: Plan;
  /** Course coordinates: subtract `scroll` for the screen. */
  marbles: { x: number; y: number; hits: number; out: boolean }[];
  scroll: number;
  winner: number;
  /** Time the winner landed the last note, or -1. */
  wonAt: number;
  run: number[];
  /** How many chords, half beats and run notes have sounded. */
  chords: number;
  ticks: number;
  runs: number;
  time: number;
}

/** A few plans ask for a bounce that cannot be made; those are swapped for another. */
function findRace(tune: Tune, marbles: number, width: number, rng: Rng): { plan: Plan; course: Course } {
  for (let attempt = 0; attempt < 12; attempt++) {
    const plan = planRace(tune, marbles, rng.fork("race"));
    const course = buildCourse(plan, width, rng.fork("course"));
    if (course) return { plan, course };
  }
  throw new Error("Could not lay out a race; try another seed");
}

export function init(p: Params, { rng, width }: InitContext): State {
  const tune = getTune(p.tune, p.transpose, rng.fork("tune"));
  const { plan, course } = findRace(tune, p.marbles, width, rng);
  const [a, b, c] = tune.chords[0].pad;
  return {
    ...course,
    plan,
    marbles: course.arcs.map(([drop]) => ({ x: drop.x, y: drop.y, hits: 0, out: false })),
    scroll: 0,
    winner: plan.outAt.indexOf(Infinity),
    wonAt: -1,
    run: [a, b, c, a + 12, b + 12, c + 12, a + 24],
    chords: 0,
    ticks: 0,
    runs: 0,
    time: 0,
  };
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  s.time = time + dt;
  const t = s.time - FIRST_NOTE;
  const out = s.marbles.filter((m) => m.out).length;

  if (s.wonAt < 0) {
    s.scroll = scrollAt(t);
    const chord = s.plan.chords[s.chords];
    if (chord && t >= chord.at * BEAT) {
      emit("chord", { bass: chord.bass, pad: chord.pad.join(","), seconds: chord.beats * BEAT });
      s.chords++;
    }
    // Every knockout adds a drum, so the music builds as the field shrinks.
    if (t >= (s.ticks * BEAT) / 2) {
      const beat = s.ticks / 2;
      if (out >= 1 && beat % 1 === 0) emit("kick");
      if (out >= 2 && beat % 1 !== 0) emit("hat");
      if (out >= 3 && beat % s.plan.beatsPerBar === s.plan.beatsPerBar - 1) emit("snap");
      s.ticks++;
    }
  } else {
    // The course rolls to a stop.
    s.scroll += SCROLL * Math.exp(-(s.time - s.wonAt) / 0.25) * dt;
  }

  s.marbles.forEach((m, i) => {
    if (t < -DROP || m.out) return;
    // The next arc starts at the moment of the bounce.
    while (m.hits < s.posts[i].length && t >= s.posts[i][m.hits].hitAt) {
      const post = s.posts[i][m.hits];
      emit("note", { marble: i, post: m.hits, pitch: post.pitch, x: post.x, lead: post.lead });
      m.hits++;
    }
    Object.assign(m, along(s.arcs[i][m.hits], t));
    if (t >= s.plan.outAt[i] * BEAT) {
      m.out = true;
      emit("out", { marble: i, x: m.x, y: m.y, bass: s.plan.chords[s.chords - 1].bass });
    }
  });

  if (s.wonAt < 0 && s.marbles[s.winner].hits === s.posts[s.winner].length) {
    s.wonAt = s.time;
    emit("win", { marble: s.winner });
  }
  if (s.wonAt >= 0 && s.runs < s.run.length && s.time >= s.wonAt + BEAT + s.runs * RUN) {
    emit("run", { pitch: s.run[s.runs], last: s.runs === s.run.length - 1 });
    s.runs++;
  }
}

export function isFinished(s: State): boolean {
  return s.runs === s.run.length;
}

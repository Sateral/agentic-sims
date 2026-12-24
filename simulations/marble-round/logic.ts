import { z } from "zod";
import { look, type InitContext, type Rng, type StepContext } from "@reels/core";
import { along, buildLayout, DROP, type Arc, type Post } from "./layout";
import { BEAT, getTune, music, pickBand, type Tune } from "@reels/tunes";

export const params = z.object({
  /** "original" writes a new melody for every seed. */
  tune: z.enum(["frere", "row", "canon", "original"]).default("frere").meta({
    title: "Tune",
    labels: { frere: "Frère Jacques", row: "Row, Row, Row Your Boat", canon: "Pachelbel's Canon", original: "New melody" },
  }),
  marbles: z.number().int().min(1).max(4).default(4).meta({ title: "Marbles", description: "They play the tune one after another, as a round." }),
  music,
  transpose: z.number().int().min(-5).max(5).default(0).meta({ title: "Pitch", description: "Semitones up or down." }),
  /** 0..1; the colour drifts from there. */
  color: z.number().min(0).max(1).default(0).meta({ title: "Starting colour" }),
  look,
});
export type Params = z.infer<typeof params>;

export function vary(rng: Rng): Partial<Params> {
  return {
    tune: rng.pick(["frere", "row", "canon", "original", "original"] as const),
    transpose: rng.int(-3, 2),
    color: rng.next(),
    music: pickBand(rng),
  };
}

/** Seconds before the first marble is let go. */
const HOLD = 0.4;
/** Time of the first note. */
export const FIRST_NOTE = HOLD + DROP;
/** Seconds between posts lighting up in the finale. */
const RUN = 0.07;

export interface State {
  tune: Tune;
  /** Marble radius. */
  radius: number;
  posts: Post[];
  arcs: Arc[];
  /** Seconds between marbles. */
  delay: number;
  marbles: { x: number; y: number; hits: number; released: boolean }[];
  chords: number;
  nextChord: number;
  /** Posts picked for the rising run at the end. */
  run: number[];
  runAt: number;
  doneAt: number;
  time: number;
}

export function init(p: Params, { rng, width, height }: InitContext): State {
  const tune = getTune(p.tune, p.transpose, rng.fork("tune"));
  const { marble, posts, arcs } = buildLayout(
    tune,
    p.marbles,
    { left: 80, right: width - 80, release: 330, top: 480, bottom: 1480, floor: height + 40 },
    rng.fork("layout"),
  );
  const home = tune.chords[0].pad.map((n) => n % 12);
  // One post per pitch of the home chord, low to high.
  const run = posts
    .map((post, i) => ({ i, pitch: post.pitch }))
    .filter(({ i, pitch }) => home.includes(pitch % 12) && posts.findIndex((o) => o.pitch === pitch) === i)
    .sort((a, b) => a.pitch - b.pitch)
    .map(({ i }) => i);
  return {
    tune,
    radius: marble,
    posts,
    arcs,
    delay: tune.delay * BEAT,
    marbles: Array.from({ length: p.marbles }, () => ({ x: arcs[0].x, y: arcs[0].y, hits: 0, released: false })),
    chords: 0,
    nextChord: FIRST_NOTE,
    run,
    runAt: 0,
    doneAt: -1,
    time: 0,
  };
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  s.time = time + dt;

  if (s.doneAt < 0 && s.time >= s.nextChord) {
    const chord = s.tune.chords[s.chords % s.tune.chords.length];
    emit("chord", { bass: chord.bass, pad: chord.pad.join(","), seconds: chord.beats * BEAT });
    s.nextChord += chord.beats * BEAT;
    s.chords++;
  }

  s.marbles.forEach((m, i) => {
    const t = s.time - FIRST_NOTE - i * s.delay;
    if (t < -DROP) return;
    if (!m.released) {
      m.released = true;
      emit("release", { marble: i });
    }
    // The next arc starts at the moment of the bounce.
    while (m.hits < s.posts.length && t >= s.arcs[m.hits + 1].t) {
      const post = s.posts[m.hits];
      emit("note", { marble: i, post: m.hits, pitch: post.pitch, x: post.x });
      m.hits++;
    }
    Object.assign(m, along(s.arcs[m.hits], t));
  });

  if (s.doneAt < 0 && s.marbles.every((m) => m.hits === s.posts.length)) s.doneAt = s.time;
  if (s.doneAt >= 0 && s.runAt < s.run.length && s.time >= s.doneAt + BEAT + s.runAt * RUN) {
    const post = s.run[s.runAt];
    emit("run", { post, pitch: s.posts[post].pitch, last: s.runAt === s.run.length - 1 });
    s.runAt++;
  }
}

export function isFinished(s: State): boolean {
  return s.doneAt >= 0 && s.runAt === s.run.length;
}

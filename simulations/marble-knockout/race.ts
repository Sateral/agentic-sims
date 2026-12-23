import type { Rng } from "@reels/core";
import type { Chord, Tune } from "../marble-round/tunes";

/** Seconds per beat (130 BPM). */
export const BEAT = 60 / 130;
/** The tune is played this many times over the whole race. */
const REPEATS = 2;
/** Screen heights between which marbles swap places, nearest the teeth first. */
const NEAR = 640;
const FAR = 1390;
/** Most a marble may gain or lose on the teeth in one beat, in pixels. */
const DRIFT = 75;
/** Two-beat bounces go so high that a marble above this would hit the teeth. */
const HEADROOM = 820;
/** Where a marble makes its last bounce before it is caught. */
const DOOMED = 485;

export interface Hit {
  /** Beats after the first note. */
  beat: number;
  pitch: number;
  /** The marble in front plays the melody; the others play chord notes. */
  lead: boolean;
}

export interface Plan {
  beatsPerBar: number;
  bars: number;
  /** `at` is the beat each chord begins on. */
  chords: (Chord & { at: number })[];
  hits: Hit[][];
  /** Screen height each marble aims for at the start of every bar. */
  heights: number[][];
  /** Beat on which each marble is caught; Infinity for the winner. */
  outAt: number[];
}

/** Ways to fill a bar with chord notes, in beats. */
const PATTERNS: Record<number, number[][]> = {
  3: [[1, 1, 1], [2, 1], [1.5, 1.5]],
  4: [[1, 1, 1, 1], [1, 1, 2], [2, 1, 1], [1.5, 1.5, 1]],
};

function shuffle<T>(rng: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Decides who is ahead when, who is caught when, and which notes everybody plays. */
export function planRace(tune: Tune, marbles: number, rng: Rng): Plan {
  const melody: { beat: number; pitch: number }[] = [];
  let beats = 0;
  for (let r = 0; r < REPEATS; r++) {
    for (const n of tune.notes) {
      melody.push({ beat: beats, pitch: n.pitch });
      beats += n.beats;
    }
  }
  const beatsPerBar = tune.chords[0].beats === 3 ? 3 : 4;
  const bars = beats / beatsPerBar;

  const chords: Plan["chords"] = [];
  for (let at = 0, i = 0; at < beats; i++) {
    const chord = tune.chords[i % tune.chords.length];
    chords.push({ ...chord, at });
    at += chord.beats;
  }
  const chordAt = (beat: number) => chords.findLast((c) => c.at <= beat)!;

  // Knockouts are spread from the first quarter to shortly before the end; the last one caught is a duel.
  const order = shuffle(rng, Array.from({ length: marbles }, (_, i) => i));
  const outBar = Array<number>(marbles).fill(Infinity);
  for (let k = 0; k < marbles - 1; k++) {
    const share = marbles === 2 ? 0.8 : 0.26 + (0.57 * k) / (marbles - 2);
    outBar[order[k]] = Math.round(share * bars);
  }

  const drift = DRIFT * beatsPerBar;
  const heights = outBar.map(() => [680]);
  const leader: number[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const alive = shuffle(rng, order.filter((i) => outBar[i] > bar));
    leader.push(alive.reduce((a, b) => (heights[b][bar] > heights[a][bar] ? b : a)));
    alive.forEach((i, rank) => {
      const spread = alive.length === 1 ? 0.45 : rank / (alive.length - 1);
      let goal = NEAR + (FAR - NEAR) * spread;
      // Whoever is caught next has to be within reach of the teeth in time.
      const left = outBar[i] - (bar + 1);
      goal = left === 0 ? DOOMED : Math.min(goal, NEAR + drift * (left - 1));
      const now = heights[i][bar];
      heights[i].push(Math.max(now - drift, Math.min(now + drift, goal)));
    });
  }

  const hits = outBar.map((end, i) => {
    const out: Hit[] = [];
    let last = 0;
    const harmony = (beat: number) => {
      const tones = chordAt(beat).pad.filter((p) => p !== last);
      last = rng.pick(tones);
      out.push({ beat, pitch: last, lead: false });
    };
    for (let bar = 0; bar < Math.min(end, bars); bar++) {
      const start = bar * beatsPerBar;
      const longest = Math.min(heights[i][bar], heights[i][bar + 1]) > HEADROOM ? 2 : 1.5;
      if (leader[bar] === i) {
        for (const n of melody.filter((n) => n.beat >= start && n.beat < start + beatsPerBar)) {
          // A long held note would mean too high a bounce, so land once in between.
          const gap = n.beat - (out.at(-1)?.beat ?? n.beat);
          if (gap > longest) harmony(n.beat - Math.floor(gap) / 2);
          out.push({ ...n, lead: true });
        }
        const rest = start + beatsPerBar - out.at(-1)!.beat;
        if (rest > longest && bar < bars - 1) harmony(start + beatsPerBar - 1);
      } else {
        let beat = start;
        const steady = Array<number>(beatsPerBar).fill(1);
        for (const b of bar === end - 1 || bar === 0 ? steady : rng.pick(PATTERNS[beatsPerBar].filter((p) => Math.max(...p) <= longest))) {
          harmony(beat);
          beat += b;
        }
      }
    }
    // The bounce into the teeth is half a beat, so the marble is still rising when they catch it.
    if (end < Infinity) {
      const jump = end * beatsPerBar - 0.5;
      while (out.at(-1)!.beat > jump) out.pop();
      if (out.at(-1)!.beat < jump) harmony(jump);
    }
    return out;
  });

  return { beatsPerBar, bars, chords, hits, heights, outAt: outBar.map((b) => b * beatsPerBar) };
}

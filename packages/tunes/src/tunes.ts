import type { Rng } from "@reels/core";

/** Seconds per beat (120 BPM). */
export const BEAT = 0.5;

export interface Note {
  /** MIDI number. */
  pitch: number;
  beats: number;
}

export interface Chord {
  bass: number;
  pad: number[];
  beats: number;
}

export interface Tune {
  /** Shown at the end; empty for generated tunes. */
  title: string;
  notes: Note[];
  /** Repeats underneath for the whole video. */
  chords: Chord[];
  /** Beats between one marble and the next. The tune must sound good against itself at this distance. */
  delay: number;
}

export type TuneId = "frere" | "row" | "canon" | "cancan" | "mountain" | "tell" | "ode" | "original";

export const TUNE_NAMES: Record<TuneId, string> = {
  frere: "Frère Jacques",
  row: "Row, Row, Row Your Boat",
  canon: "Pachelbel's Canon",
  cancan: "Can-can",
  mountain: "In the Hall of the Mountain King",
  tell: "William Tell",
  ode: "Ode to Joy",
  original: "New melody",
};

/** "60:1 62:.5" is middle C for a beat, then D for half a beat. */
const parse = (text: string): Note[] =>
  text.split(/\s+/).map((part) => {
    const [pitch, beats] = part.split(":").map(Number);
    return { pitch, beats };
  });

const Am = { bass: 45, pad: [57, 60, 64] };
const B = { bass: 47, pad: [59, 63, 66] };
const Bb = { bass: 46, pad: [58, 62, 65] };
const C = { bass: 48, pad: [60, 64, 67] };
const G = { bass: 43, pad: [59, 62, 67] };

// All are traditional or long out of copyright: the youngest composer here, Grieg, died in 1907.
const CLASSICS: Record<Exclude<TuneId, "original">, Tune> = {
  frere: {
    title: "Frère Jacques",
    notes: parse(
      "72:1 74:1 76:1 72:1 72:1 74:1 76:1 72:1 " +
        "76:1 77:1 79:2 76:1 77:1 79:2 " +
        "79:.5 81:.5 79:.5 77:.5 76:1 72:1 79:.5 81:.5 79:.5 77:.5 76:1 72:1 " +
        "72:1 67:1 72:2 72:1 67:1 72:2",
    ),
    chords: [
      { bass: 48, pad: [60, 64, 67], beats: 4 },
      { bass: 43, pad: [60, 64, 67], beats: 4 },
    ],
    delay: 8,
  },
  row: {
    title: "Row, Row, Row Your Boat",
    // In 6/8: half a "beat" here is one eighth note.
    notes: parse(
      "72:1.5 72:1.5 72:1 74:.5 76:1.5 76:1 74:.5 76:1 77:.5 79:3 " +
        "84:.5 84:.5 84:.5 79:.5 79:.5 79:.5 76:.5 76:.5 76:.5 72:.5 72:.5 72:.5 " +
        "79:1 77:.5 76:1 74:.5 72:3",
    ),
    chords: [
      { bass: 48, pad: [60, 64, 67], beats: 3 },
      { bass: 43, pad: [60, 64, 67], beats: 3 },
    ],
    delay: 6,
  },
  canon: {
    title: "Pachelbel's Canon",
    notes: parse(
      "78:1 76:1 74:1 73:1 71:1 69:1 71:1 73:1 " +
        "62:.5 66:.5 69:.5 67:.5 66:.5 62:.5 66:.5 64:.5 62:.5 59:.5 62:.5 69:.5 67:.5 71:.5 69:.5 67:.5 " +
        "66:.5 62:.5 64:.5 73:.5 74:.5 78:.5 81:.5 69:.5 71:.5 67:.5 69:.5 66:.5 62:.5 74:.5 74:.5 73:.5",
    ),
    chords: (
      [
        [50, 62, 66, 69],
        [45, 61, 64, 69],
        [47, 59, 62, 66],
        [42, 57, 61, 66],
        [43, 59, 62, 67],
        [50, 57, 62, 66],
        [43, 59, 62, 67],
        [45, 57, 61, 64],
      ] as const
    ).map(([bass, ...pad]) => ({ bass, pad, beats: 1 })),
    delay: 8,
  },
  // The last four only work alone, not as a round.
  cancan: {
    title: "Can-can (Offenbach)",
    notes: parse(
      "72:2 74:.5 77:.5 76:.5 74:.5 79:1 79:1 79:.5 81:.5 76:.5 77:.5 74:1 74:1 74:.5 77:.5 76:.5 74:.5 " +
        "72:.5 84:.5 83:.5 81:.5 79:.5 77:.5 76:.5 74:.5 " +
        "72:2 74:.5 77:.5 76:.5 74:.5 79:1 79:1 79:.5 81:.5 76:.5 77:.5 74:1 74:1 74:.5 77:.5 76:.5 74:.5 " +
        "72:.5 79:.5 74:.5 76:.5 72:2",
    ),
    chords: [C, G, C, C, G, G, C, G, C, G, C, C, G, G, C, C].map((c) => ({ ...c, beats: 2 })),
    delay: 32,
  },
  mountain: {
    title: "In the Hall of the Mountain King (Grieg)",
    notes: [0, 7].flatMap((up) =>
      parse(
        "69:.5 71:.5 72:.5 74:.5 76:.5 72:.5 76:1 75:.5 71:.5 75:1 74:.5 70:.5 74:1 " +
          "69:.5 71:.5 72:.5 74:.5 76:.5 72:.5 76:.5 81:.5 79:.5 76:.5 72:.5 76:.5 79:2",
      ).map((n) => ({ ...n, pitch: n.pitch + up })),
    ),
    chords: [0, 7].flatMap((up) =>
      [Am, Am, B, Bb, Am, Am, C, C].map(({ bass, pad }) => ({ bass: bass + (up ? up - 12 : 0), pad: pad.map((p) => p + (up ? up - 12 : 0)), beats: 2 })),
    ),
    delay: 32,
  },
  tell: {
    title: "William Tell (Rossini)",
    notes: [0, 1].flatMap(() =>
      parse(
        "67:.5 67:.25 67:.25 67:.5 67:.25 67:.25 72:.5 74:.5 76:.5 67:.25 67:.25 67:.5 67:.25 67:.25 72:.5 76:.25 76:.25 74:.5 71:.5 67:.5 67:.25 67:.25 " +
          "67:.5 67:.25 67:.25 67:.5 67:.25 67:.25 72:.5 74:.5 76:.5 72:.25 76:.25 79:1.25 77:.25 76:.25 74:.25 72:.5 76:.5 72:1",
      ),
    ),
    chords: [C, C, C, G, C, C, G, C].map((c) => ({ ...c, beats: 2 })),
    delay: 32,
  },
  ode: {
    title: "Ode to Joy (Beethoven)",
    notes: parse(
      "76:1 76:1 77:1 79:1 79:1 77:1 76:1 74:1 72:1 72:1 74:1 76:1 76:1.5 74:.5 74:2 " +
        "76:1 76:1 77:1 79:1 79:1 77:1 76:1 74:1 72:1 72:1 74:1 76:1 74:1.5 72:.5 72:2",
    ),
    chords: [C, C, G, G, C, C, C, G, C, C, G, G, C, C, G, C].map((c) => ({ ...c, beats: 2 })),
    delay: 32,
  },
};

const LOOP: Chord[] = [
  { bass: 45, pad: [57, 60, 64], beats: 2 },
  { bass: 41, pad: [57, 60, 65], beats: 2 },
  { bass: 48, pad: [55, 60, 64], beats: 2 },
  { bass: 43, pad: [55, 59, 62], beats: 2 },
];
const RHYTHMS = [
  [1, 1],
  [0.5, 0.5, 1],
  [1, 0.5, 0.5],
  [0.5, 0.5, 0.5, 0.5],
];

/** A new melody from chord tones over a fixed loop, so any two phrases fit together. */
function compose(rng: Rng): Tune {
  const notes: Note[] = [];
  let last = 72;
  for (let phrase = 0; phrase < 3; phrase++) {
    // Each phrase sits in its own range and gets busier, so the layers stay apart.
    const middle = [74, 69, 79][phrase];
    for (const chord of LOOP) {
      const tones = [0, 12, 24].flatMap((up) => chord.pad.map((p) => p + up)).filter((p) => Math.abs(p - middle) <= 7);
      for (const beats of RHYTHMS[rng.int(0, 1) + phrase]) {
        // Prefer a nearby tone other than the one just played.
        const near = tones.filter((p) => p !== last).sort((a, b) => Math.abs(a - last) - Math.abs(b - last));
        last = near[Math.min(near.length - 1, rng.int(0, 2))];
        notes.push({ pitch: last, beats });
      }
    }
  }
  return { title: "", notes, chords: LOOP, delay: 8 };
}

export function getTune(id: TuneId, transpose: number, rng: Rng): Tune {
  const tune = id === "original" ? compose(rng) : CLASSICS[id];
  return {
    ...tune,
    notes: tune.notes.map((n) => ({ ...n, pitch: n.pitch + transpose })),
    chords: tune.chords.map((c) => ({ ...c, bass: c.bass + transpose, pad: c.pad.map((p) => p + transpose) })),
  };
}

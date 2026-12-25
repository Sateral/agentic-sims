/** An old computer tries to be funny: it beeps a line, and the band answers with something stupid. The tune is our own. */
import { createRng, track, type SoundCue } from "@reels/core";
import type { Band } from "./band";

type Cue = Exclude<SoundCue, { hush: number }>;
/** Eighth note of the bar to start on, how many it lasts, and the pitch. */
type Note = [at: number, length: number, note: number];

const EIGHTH = track.BEAT / 2;

const CHORDS = {
  C: { bass: 48, fifth: 43, pad: [64, 67, 72] },
  F: { bass: 41, fifth: 48, pad: [65, 69, 72] },
  G: { bass: 43, fifth: 50, pad: [62, 67, 71] },
};

type Chord = (typeof CHORDS)[keyof typeof CHORDS];

interface Bar {
  chord: Chord;
  tune?: Note[];
  answer?: Answer;
  /** The band falls silent, and the computer goes on by itself. */
  alone?: boolean;
  loud?: boolean;
}

/** What the band has to say about a line, by sixteenth note, over the chord of the bar after it. */
type Answer = (chord: Chord) => [at: number, cue: Cue][];

const beep = (note: number, seconds = 0.11, gain = 0.3): Cue => ({ preset: "beep", note, seconds, gain, pan: 0.2, reverb: 0.1 });
const wood = (note: number): Cue => ({ preset: "wood", note, gain: 0.45 });
const wah = (note: number, seconds: number): Cue => ({ preset: "trombone", note, seconds, gain: 0.42 });
const honk = (note: number): Cue => ({ preset: "honk", note, gain: 0.45 });
const slide = (note: number, seconds: number): Cue => ({ preset: "slide", note, seconds, gain: 0.28 });

/** How a song says hello. */
const BOOPS: Answer = ({ pad }) => [[0, beep(pad[2] + 12)], [2, beep(pad[2] + 12)], [4, beep(pad[1] + 24)], [8, beep(pad[0] + 24)]];

/** The jokes, in pairs: a setup, and what it leads to. */
const JOKES: [Answer, Answer][] = [
  [
    // Showing off, and then missing the last note by a lot.
    ({ pad }) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1].flatMap((step, at): [number, Cue][] => {
      const note = pad[step % 3] + 12 * Math.floor(step / 3);
      return [[at, { preset: "marimba", note, gain: 0.24 }], [at, beep(note, 0.07, 0.16)]];
    }),
    () => [[0, { preset: "recorder", note: 85, seconds: 0.6, gain: 0.3 }], [0, { preset: "tuba", note: 54, seconds: 0.6, gain: 0.4 }], [0, { preset: "kazoo", note: 74, seconds: 0.6, gain: 0.2 }], [10, honk(60)]],
  ],
  // Someone is sad, and someone else has a slide whistle.
  [({ pad }) => [[0, wah(pad[0] - 1, 0.22)], [4, wah(pad[0] - 2, 0.22)], [8, wah(pad[0] - 3, 0.7)]], () => [[0, slide(86, 0.7)], [7, slide(86, -0.7)]]],
  // Fast asleep, until the alarm goes off.
  [() => [[0, { preset: "trombone", note: 41, seconds: 0.6, gain: 0.5 }], [6, slide(84, 0.5)]], () => [0, 1, 2, 4, 5, 6, 8, 9, 10].map((at) => [at, beep(91, 0.05, 0.22)])],
  // Tick, tock, ta-daa.
  [() => [0, 2, 4, 6, 8, 10, 12, 14].map((at, i) => [at, wood(i % 2 ? 72 : 79)]), ({ pad }) => [[0, wah(pad[0], 0.12)], [2, wah(pad[0], 0.12)], [4, wah(pad[2], 0.6)]]],
  // Up the stairs, and down all at once.
  [() => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((at) => [at, wood(74 + at * 2)]), () => [[0, slide(79, -0.6)], [6, { preset: "kick", gain: 0.7 }], [6, { preset: "splash", gain: 0.3 }], [10, honk(56)]]],
  // Ba dum, tss.
  [({ pad }) => [[0, beep(pad[0] + 12)], [4, beep(pad[0] + 12)]], () => [[0, { preset: "snap", gain: 0.6 }], [2, { preset: "kick", gain: 0.6 }], [5, { preset: "splash", gain: 0.4, reverb: 0.2 }]]],
  // Traffic, and a spring.
  [() => [[0, honk(58)], [2, honk(58)], [4, honk(63)], [9, honk(56)]], () => [[0, { preset: "boing", note: 52, gain: 0.5 }], [6, { preset: "boing", note: 57, gain: 0.4 }], [11, { preset: "boing", note: 64, gain: 0.3 }]]],
  // The tuba has a solo. It should not.
  [({ bass }) => [0, 3, 4, 6, 8, 11, 12].map((at, i) => [at, { preset: "tuba", note: bass + [12, 12, 14, 16, 19, 18, 17][i], seconds: 0.16, gain: 0.5 }]), ({ pad }) => [[0, { preset: "kazoo", note: pad[0], seconds: 0.2, gain: 0.3 }], [3, { preset: "kazoo", note: pad[0] + 1, seconds: 0.2, gain: 0.3 }], [6, { preset: "kazoo", note: pad[0], seconds: 0.7, gain: 0.3 }]]],
];

const { C, F, G } = CHORDS;
const VERSE: [under: Chord, after: Chord, tune: Note[]][] = [
  [C, C, [[0, 1, 79], [1, 1, 81], [2, 1, 79], [3, 1, 76], [4, 2, 84], [6, 2, 79]]],
  [G, G, [[0, 1, 79], [1, 1, 81], [2, 1, 79], [3, 1, 77], [4, 2, 86], [6, 2, 83]]],
  [F, F, [[0, 1, 77], [1, 1, 81], [2, 1, 81], [3, 1, 84], [4, 1, 81], [5, 3, 89]]],
  [G, C, [[0, 1, 79], [1, 1, 83], [2, 1, 83], [3, 1, 86], [4, 1, 83], [5, 3, 84]]],
];
const verse = (...jokes: [Answer, Answer][]): Bar[] =>
  jokes.flat().flatMap((answer, i): Bar[] => [{ chord: VERSE[i][0], tune: VERSE[i][2] }, { chord: VERSE[i][1], answer }]);

const four = (...[a, b, c, d]: number[]): Note[] => [[0, 2, a], [2, 1, b], [3, 1, c], [4, 3, d]];
const CHORUS: Bar[] = [
  { chord: C, loud: true, tune: four(79, 81, 83, 84) },
  { chord: C, loud: true, tune: four(84, 83, 81, 79) },
  { chord: F, loud: true, tune: [[0, 1, 81], [1, 1, 81], [2, 1, 84], [3, 1, 81], [4, 3, 77]] },
  { chord: G, loud: true, tune: [[0, 1, 83], [1, 1, 79], [2, 1, 83], [3, 1, 79], [4, 1, 83], [6, 1, 86]] },
  { chord: C, loud: true, tune: four(79, 81, 83, 84) },
  { chord: C, loud: true, tune: four(84, 86, 84, 88) },
  // Five times the same dull note, in front of everyone.
  { chord: F, alone: true, tune: [[0, 1, 72], [1, 1, 72], [2, 1, 72], [3, 1, 72], [4, 2, 72]] },
  { chord: G, tune: [[0, 1, 79], [1, 1, 81], [2, 1, 83], [3, 1, 86], [4, 3, 84]], answer: () => [8, 10, 12, 13, 14, 15].map((at, i) => [at, { preset: "snap", gain: 0.2 + i * 0.05 }]) },
];

const songs = new Map<number, Bar[]>();
/** Every song starts the same way and then takes its own pick of the jokes. */
function songOf(song: number): Bar[] {
  let bars = songs.get(song);
  if (!bars) {
    const rng = createRng(song, "computer");
    const jokes = [...JOKES];
    const draw = () => jokes.splice(rng.int(0, jokes.length - 1), 1)[0];
    bars = [...verse([BOOPS, BOOPS], draw()), ...CHORUS, ...verse(draw(), draw()), ...CHORUS];
    songs.set(song, bars);
  }
  return bars;
}

/** One sixteenth note of the song. */
function sixteenth(song: number, pulse: number, intensity: number): Cue[] {
  const bars = songOf(song);
  const bar = bars[Math.floor(pulse / 16) % bars.length];
  const at = pulse % 16;
  const { bass, fifth, pad } = bar.chord;
  const loud = bar.loud || intensity >= 3;
  const cues: Cue[] = (bar.answer?.(bar.chord) ?? []).filter(([when]) => when === at).map(([, cue]) => cue);
  for (const [start, length, note] of bar.tune ?? []) {
    if (start * 2 !== at) continue;
    // An octave down, as high beeps get on people's nerves.
    cues.push(beep(note - 12, Math.min(0.4, length * EIGHTH * 0.7), loud ? 0.36 : 0.42));
    if (bar.alone) continue;
    // In the chorus everybody knows the tune.
    cues.push({ preset: "marimba", note, gain: 0.16, pan: -0.2 });
    if (loud) cues.push({ preset: "kazoo", note: note - 12, seconds: length * EIGHTH * 0.8, gain: 0.17, pan: 0.35 });
  }
  if (bar.alone) return cues;

  // Oom on the beat, pah after it. The chorus does it twice as often.
  const often = loud ? 4 : 8;
  if (at % often === 0) cues.push({ preset: "tuba", note: at % (often * 2) === 0 ? bass : fifth, seconds: 0.18, gain: 0.4 });
  if (at % often === often / 2) pad.forEach((note, i) => cues.push({ preset: "accordion", note, seconds: 0.1, gain: 0.1, pan: (i - 1) * 0.4 }));
  if (at % 4 === 2) cues.push({ preset: "wood", note: at % 8 === 2 ? 84 : 79, gain: 0.16, pan: 0.4 });
  if (at % (loud ? 4 : 8) === 0) cues.push({ preset: "kick", gain: loud ? 0.55 : 0.4 });
  if (at % 8 === 4) cues.push({ preset: "snap", gain: loud ? 0.38 : 0.24, reverb: 0.2 });
  if (loud && at % 4 === 2) cues.push({ preset: "hat", gain: 0.26, pan: 0.25 });
  if (intensity >= 3 && at % 2 === 1) cues.push({ preset: "hat", gain: 0.16, pan: -0.25 });
  if (loud && pulse % 128 === 0) cues.push({ preset: "splash", gain: 0.26, reverb: 0.2 });
  return cues;
}

export const COMPUTER: Band = {
  title: "Stupid computer",
  tunes: ["ode", "cancan", "mountain"],
  key: () => 0,
  play: sixteenth,
  member: (who, note, seconds) => [
    { preset: "beep" as const, note, seconds: Math.min(0.2, seconds) },
    { preset: "tuba" as const, note: note - 12, seconds },
    { preset: "marimba" as const, note },
    { preset: "kazoo" as const, note, seconds },
  ][who % 4],
  pad: (note) => ({ preset: "accordion", note, seconds: 0.12 }),
  count: () => [beep(72, 0.14, 0.45), { preset: "kick", gain: 0.35 }],
  go: () => [beep(84, 0.4, 0.45), { preset: "splash", gain: 0.2 }],
  lead: (_, pan) => [{ ...beep(84, 0.06, 0.16), pan }, { ...beep(91, 0.1, 0.16), pan, delay: 0.07 }],
  flop(_, last) {
    const thump: Cue = { preset: "kick", gain: 0.7, reverb: 0.3 };
    if (last) return [thump, { preset: "splash", gain: 0.25 }, slide(86, 0.45)];
    // Wrong answer. Then everyone goes "aww".
    const buzz = [0.15, 0.42].flatMap((delay, i) => [45, 46].map((note): Cue => ({ ...beep(note, i ? 0.5 : 0.18, 0.3), pan: 0, delay })));
    return [{ hush: 1.7 }, thump, ...buzz, { ...wah(60, 0.2), delay: 1.05 }, { ...wah(59, 0.55), delay: 1.27 }];
  },
  finish: () => [
    { preset: "tuba", note: 48, seconds: 0.4, gain: 0.3 },
    { preset: "kick", gain: 0.6 },
    { preset: "splash", gain: 0.25, reverb: 0.3 },
    ...[72, 76, 79, 84].map((note, i): Cue => ({ ...beep(note, 0.6, 0.16), pan: (i - 1.5) * 0.3 })),
    { ...honk(60), delay: 1.35 },
  ],
  tag: (_, delay) => [{ ...honk(60), delay }],
};

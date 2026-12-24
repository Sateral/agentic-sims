/**
 * Silly music. A band is an arrangement of eight bars or so, written down as sounds per sixteenth note, that repeats
 * a semitone higher every time. Its clock is the shared one of 120 BPM (`track.BEAT`).
 */
import { z } from "zod";
import { createRng, track, type Rng, type SimEvent, type SoundCue, type SoundRule } from "@reels/core";
import { getTune, type Chord, type TuneId } from "./tunes";

const BANDS = ["doowop", "cats", "kazoo", "recorder"] as const;
export type Band = (typeof BANDS)[number];

/** The "Music" setting. Calm stays the default, because videos made before this setting existed had that. */
export const music = z.enum(["calm", ...BANDS]).default("calm").meta({
  title: "Music",
  labels: { calm: "Calm", doowop: "Doo-wop nonsense", cats: "Cat choir", kazoo: "Kazoo marching band", recorder: "Terrible recorder" },
});
export type Music = z.infer<typeof music>;

/** For automatic videos, which are always silly. */
export const pickBand = (rng: Rng): Band => rng.pick(BANDS);

/** Famous tunes that suit each band. Doo-wop makes up its own. */
export const TUNES_OF: Record<Exclude<Band, "doowop">, readonly Exclude<TuneId, "original">[]> = {
  cats: ["ode", "mountain", "cancan"],
  kazoo: ["cancan", "tell", "mountain"],
  recorder: ["ode", "mountain", "tell"],
};

type Pitched = Extract<SoundCue, { preset: string }>;
/** A sound in the score, and how intense the video must be (0 to 3) for it to join in. */
type Part = Pitched & { from: number };

interface Score {
  /** Sounds starting on each sixteenth note. */
  at: Part[][];
  /** Semitones from C. */
  key: number;
}

const SIXTEENTH = track.BEAT / 4;
/** Off-beats come late in swing. */
const SWING = 0.07;

const bandOf = (params: Record<string, unknown>): Band | null => (BANDS.includes(params.music as Band) ? (params.music as Band) : null);
const up = <T extends SoundCue>(cue: T, semitones: number): T => ("note" in cue && cue.note !== undefined ? { ...cue, note: cue.note + semitones } : cue);

const scores = new Map<string, Score>();
/** `fast` is the final sprint: the same tune at twice the speed. */
function scoreOf(band: Band, song: number, fast: boolean): Score {
  const id = `${band}:${song}:${fast}`;
  let score = scores.get(id);
  if (!score) {
    const rng = createRng(song, band);
    const key = rng.int(-3, 1);
    score = { key, at: band === "doowop" ? doowop(rng, fast) : famous(band, rng, fast) };
    scores.set(id, score);
  }
  return score;
}

function sheet(sixteenths: number) {
  const at: Part[][] = Array.from({ length: sixteenths }, () => []);
  return { at, add: (when: number, from: number, cue: Pitched) => void at[Math.floor(when) % sixteenths].push({ ...cue, delay: (cue.delay ?? 0) + (when % 1) * SIXTEENTH, from }) };
}

// ---------------------------------------------------------------- Doo-wop

/** Rhythms of one bar: sixteenth to start on, how many it lasts, and the syllable. */
const LICKS: [at: number, length: number, say: string][][] = [
  [[0, 2, "doo"], [2, 2, "bah"], [4, 4, "dee"], [10, 2, "doo"], [12, 3, "bah"]],
  [[0, 4, "shoo"], [4, 2, "bah"], [6, 4, "doo"], [12, 3, "wah"]],
  [[2, 2, "bah"], [4, 2, "dee"], [6, 2, "bah"], [8, 5, "bah"]],
  [[0, 2, "dee"], [2, 2, "dee"], [4, 2, "dee"], [6, 4, "wow"], [12, 2, "bop"]],
  [[0, 3, "wah"], [4, 3, "wah"], [8, 2, "doo"], [10, 2, "bah"], [12, 3, "dee"]],
];
const ANSWERS: [at: number, length: number, say: string][][] = [
  [[8, 2, "bop"], [10, 2, "shoo"], [12, 2, "bop"]],
  [[6, 2, "wop"], [10, 2, "wop"], [12, 2, "wop"]],
  [[4, 6, "ooh"], [12, 2, "wah"]],
];
const BASSES: [at: number, step: "root" | "fifth" | "under", say: string][][] = [
  [[0, "root", "bom"], [4, "root", "bah"], [6, "fifth", "bah"], [8, "root", "bom"], [12, "under", "bom"]],
  [[0, "root", "bom"], [3, "root", "bah"], [6, "fifth", "bom"], [10, "fifth", "bah"], [12, "under", "bah"], [14, "under", "bah"]],
  [[0, "root", "ding"], [4, "fifth", "ding"], [8, "root", "bom"], [10, "root", "bah"], [12, "under", "bom"]],
];
/** Pairs of chords under two bars; I, vi, IV and V, as in countless songs. */
const TURNS = {
  I: { bass: 48, pad: [60, 64, 67] },
  vi: { bass: 45, pad: [60, 64, 69] },
  IV: { bass: 41, pad: [60, 65, 69] },
  V: { bass: 43, pad: [59, 62, 67] },
};
const ROUNDS: (keyof typeof TURNS)[][] = [["I", "vi", "IV", "V"], ["I", "IV", "I", "V"], ["I", "vi", "V", "V"]];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** Four singers with a lot to say and no words to say it with. */
function doowop(rng: Rng, fast: boolean): Part[][] {
  const { at, add } = sheet(128);
  const round = rng.pick(ROUNDS);
  const bass = rng.pick(BASSES);
  const answer = rng.pick(ANSWERS);
  // A A B A': one lick returns until everyone knows it.
  const first = Math.floor(rng.range(0, LICKS.length));
  const other = (first + rng.int(1, LICKS.length - 1)) % LICKS.length;
  const shapes = [0, 1].map(() => LICKS[0].map(() => rng.int(-2, 2)));
  const swing = (n: number) => (n % 4 === 2 ? SWING : 0);

  for (let bar = 0; bar < 8; bar++) {
    const chord = TURNS[round[bar % 4]];
    const start = bar * 16;
    for (const [n, step, say] of bass) {
      const note = chord.bass + { root: 0, fifth: 7, under: -5 }[step];
      add(start + n, 0, { preset: "voice", say, note: note < 41 ? note + 12 : note, seconds: say === "bah" ? 0.14 : 0.34, gain: 0.3, delay: swing(n) });
      if (n % 8 === 0) add(start + n, 1, { preset: "bass", note: note < 38 ? note + 12 : note, gain: 0.16 });
    }
    // Lead and choir take turns.
    const phrase = bar % 4 === 2 ? 1 : 0;
    const lick = LICKS[phrase ? other : first];
    const closing = bar === 7;
    let last = 72;
    if (bar % 2 === 0 || closing || fast) {
      lick.forEach(([n, length, say], i) => {
        const target = 72 + 2 * shapes[phrase][i % shapes[phrase].length] + (bar >= 4 ? 2 : 0);
        const strong = n % 8 === 0 || length >= 4;
        const pool = strong ? [0, 12].flatMap((o) => chord.pad.map((p) => p + o)) : [60, 72].flatMap((o) => MAJOR.map((d) => o + d));
        const note = pool.reduce((a, b) => (Math.abs(b - target) + (b === last ? 0.6 : 0) < Math.abs(a - target) + (a === last ? 0.6 : 0) ? b : a));
        last = note;
        add(start + n, 0, { preset: "voice", say, note, seconds: Math.max(0.12, length * SIXTEENTH - 0.03), gain: 0.42, pan: -0.12, reverb: 0.2, delay: swing(n) });
        if (bar >= 4) add(start + n, 2, { preset: "voice", say, note: below(note, chord.pad), seconds: Math.max(0.12, length * SIXTEENTH - 0.03), gain: 0.15, pan: 0.3, reverb: 0.25, delay: swing(n) });
      });
    }
    if (bar % 2 === 1 || fast) {
      for (const [n, length, say] of answer) {
        chord.pad.forEach((note, i) => add(start + n, 0, { preset: "voice", say, note, seconds: length * SIXTEENTH, gain: 0.13, pan: (i - 1) * 0.55, reverb: 0.25, delay: swing(n) + i * 0.008 }));
      }
    } else {
      chord.pad.forEach((note, i) => add(start, 1, { preset: "voice", say: "ooh", note, seconds: 1.7, gain: 0.06, pan: (i - 1) * 0.6, reverb: 0.35 }));
    }
    for (const n of [4, 12]) add(start + n, 0, { preset: "snap", gain: 0.24, reverb: 0.3 });
    for (const n of [0, 8]) add(start + n, 1, { preset: "kick", gain: 0.34 });
    for (const n of [2, 6, 10, 14]) add(start + n, 2, { preset: "hat", gain: 0.12, pan: 0.25, delay: SWING });
    if (fast) for (const n of [0, 4, 8, 12]) add(start + n, 3, { preset: "voice", say: "ding", note: chord.pad[(n / 4) % 3] + 24, seconds: 0.2, gain: 0.09, pan: 0.5, reverb: 0.3 });
  }
  return at;
}

/** The nearest chord note at least a third below. */
function below(note: number, pad: number[]): number {
  for (let n = note - 3; ; n--) if (pad.some((p) => (p - n) % 12 === 0)) return n;
}

// ---------------------------------------------------------------- Famous tunes, played badly

function famous(band: Exclude<Band, "doowop">, rng: Rng, fast: boolean): Part[][] {
  const tune = getTune(rng.pick(TUNES_OF[band]), 0, rng);
  // Tunes with sixteenth notes are fast enough already.
  const speed = fast && Math.min(...tune.notes.map((n) => n.beats)) >= 0.5 ? 2 : 1;
  const total = tune.notes.reduce((sum, n) => sum + n.beats, 0) * 4;
  const { at, add } = sheet(total / speed);

  let when = 0;
  for (const { pitch, beats } of tune.notes) {
    melody(band, rng, (from, cue, late = 0) => add(when / speed + late, from, cue), pitch, (beats * track.BEAT) / speed, when % 16 === 0);
    when += beats * 4;
  }
  // Two chords a bar, whatever the speed of the tune, with the bass on the beat and the chord after it.
  const chordAt = (n: number): Chord => tune.chords[Math.floor((n * speed) / 4 / tune.chords[0].beats) % tune.chords.length];
  for (let n = 0; n < at.length; n += 4) oompah(band, add, n, chordAt(n));
  return at;
}

type Play = (from: number, cue: Pitched, lateSixteenths?: number) => void;

function melody(band: Exclude<Band, "doowop">, rng: Rng, play: Play, pitch: number, seconds: number, first: boolean): void {
  if (band === "cats") {
    // The big cat leads, and the kitten joins in an octave up.
    play(0, { preset: "meow", note: pitch, seconds: Math.min(0.6, Math.max(0.16, seconds * 0.92)), gain: 0.6, pan: -0.15, reverb: 0.2 });
    play(2, { preset: "meow", note: pitch + 12, seconds: Math.max(0.14, seconds * 0.7), gain: 0.14, pan: 0.45, reverb: 0.25 }, 0.25);
    return;
  }
  if (band === "kazoo") {
    play(0, { preset: "kazoo", note: pitch, seconds: Math.max(0.08, Math.min(0.9, seconds * 0.85)), gain: 0.3, pan: -0.1, reverb: 0.12 });
    // A second kazoo that is not quite sure when to start.
    play(2, { preset: "kazoo", note: pitch - 5, seconds: Math.max(0.08, seconds * 0.7), gain: 0.11, pan: 0.4, reverb: 0.15 }, 0.2);
    return;
  }
  // Mostly the right note. Sometimes the wrong one, found out quickly, and sometimes a squeak.
  const slip = rng.next();
  const long = Math.max(0.1, Math.min(1, seconds * 0.93));
  if (!first && slip < 0.13 && seconds >= 0.24) {
    play(0, { preset: "recorder", note: pitch + rng.pick([-1, 1, 2]), seconds: 0.09, gain: 0.34, reverb: 0.15 });
    play(0, { preset: "recorder", note: pitch, seconds: long - 0.1, gain: 0.36, reverb: 0.15, delay: 0.11 });
  } else if (!first && slip < 0.2) {
    play(0, { preset: "recorder", note: pitch, seconds: long * 0.5, gain: 0.36, reverb: 0.15 });
    play(0, { preset: "recorder", note: pitch + 19, seconds: Math.min(0.12, long * 0.5), gain: 0.2, reverb: 0.3, delay: long * 0.5 });
  } else {
    play(0, { preset: "recorder", note: pitch, seconds: long, gain: 0.36, reverb: 0.15 });
  }
}

function oompah(band: Band, add: (when: number, from: number, cue: Pitched) => void, n: number, { bass, pad }: Chord): void {
  const beat = (n / 4) % 4;
  const low = bass > 47 ? bass - 12 : bass;
  // Root, then the fifth below or above it.
  const oom = beat % 2 === 0 ? low : low + (low > 42 ? -5 : 7);
  if (band === "kazoo") {
    add(n, 0, { preset: "tuba", note: oom + 12, seconds: 0.2, gain: 0.34 });
    pad.forEach((note, i) => add(n + 2, 0, { preset: "accordion", note, seconds: 0.1, gain: 0.1, pan: (i - 1) * 0.3 }));
    add(n + 2, 1, { preset: "wood", note: beat % 2 ? 84 : 79, gain: 0.16, pan: 0.4 });
    if (beat % 2 === 0) add(n, 1, { preset: "kick", gain: 0.4 });
    else add(n, 1, { preset: "snap", gain: 0.24 });
    if (beat === 3) add(n + 3, 2, { preset: "honk", note: 57, gain: 0.16, pan: -0.5 });
    if (beat === 0) add(n, 3, { preset: "splash", gain: 0.12, pan: 0.2 });
    return;
  }
  if (band === "cats") {
    add(n, 0, { preset: "pluck", note: oom + 12, gain: 0.26 });
    add(n, 0, { preset: "bass", note: oom + 12, gain: 0.14 });
    pad.forEach((note, i) => add(n + 2, 0, { preset: "pluck", note: note + 12, gain: 0.12, pan: (i - 1) * 0.4 }));
    if (beat % 2 === 1) add(n, 1, { preset: "snap", gain: 0.2, reverb: 0.2 });
    if (beat % 2 === 0) add(n, 1, { preset: "kick", gain: 0.32 });
    add(n + 2, 2, { preset: "wood", note: 86, gain: 0.12, pan: 0.35 });
    if (beat === 3) add(n + 2, 1, { preset: "meow", note: pad[1] - 5, seconds: 0.22, gain: 0.12, pan: 0.6, reverb: 0.2 });
    return;
  }
  // The recorder gets the grandest backing of them all.
  if (beat % 2 === 0) {
    pad.forEach((note, i) => add(n, 0, { preset: "voice", say: "aah", note: note - 12, seconds: 0.93, gain: 0.12, pan: (i - 1) * 0.6, reverb: 0.5 }));
    add(n, 0, { preset: "trombone", note: low + 12, seconds: 0.45, gain: 0.2, reverb: 0.25 });
    add(n, 0, { preset: "kick", gain: 0.5, reverb: 0.35 });
  }
  for (const late of [0, 1, 2, 3]) if (beat !== 0 || late === 0) add(n + late, late % 2 ? 2 : 1, { preset: "snap", gain: late === 0 && beat % 2 ? 0.24 : 0.07, reverb: 0.3 });
  if (beat === 0) add(n, 2, { preset: "splash", gain: 0.16, reverb: 0.3 });
}

// ---------------------------------------------------------------- Bounces that play a tune

/** Up to four members per band, told apart by voice and octave, so that you can hear who is playing. */
const MEMBERS: Record<Band, { preset: Pitched["preset"]; say?: string; octave: number }[]> = {
  doowop: [{ preset: "voice", say: "doo", octave: 0 }, { preset: "voice", say: "bom", octave: -1 }, { preset: "voice", say: "dee", octave: 0 }, { preset: "voice", say: "wah", octave: -1 }],
  cats: [{ preset: "meow", octave: 0 }, { preset: "meow", octave: -1 }, { preset: "meow", octave: 1 }, { preset: "meow", octave: 0 }],
  kazoo: [{ preset: "kazoo", octave: 0 }, { preset: "tuba", octave: -1 }, { preset: "accordion", octave: 0 }, { preset: "trombone", octave: -1 }],
  recorder: [{ preset: "recorder", octave: 0 }, { preset: "trombone", octave: -1 }, { preset: "recorder", octave: 1 }, { preset: "voice", say: "aah", octave: -1 }],
};

export function member(band: Band, who: number, note: number, seconds: number): Pitched {
  const { preset, say, octave } = MEMBERS[band][who % 4];
  return { preset, say, note: note + 12 * octave, seconds };
}

/** Which note of a famous tune the `i`th bounce plays. Doo-wop borrows one too: made-up tunes are nothing to wait for. */
export function bounceTune(band: Band, song: number, i: number): number {
  const rng = createRng(song, "bounce");
  const { notes } = getTune(rng.pick(band === "doowop" ? TUNES_OF.cats : TUNES_OF[band]), rng.int(-3, 1), rng);
  return notes[i % notes.length].pitch;
}

// ---------------------------------------------------------------- Sound rules for simulations with a clock

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);

/** Uses `calm` when the music setting says so, and `silly` otherwise. */
export const either =
  (calm: SoundRule, silly: (ev: SimEvent, band: Band, index: number, params: Record<string, unknown>) => SoundCue[]): SoundRule =>
  (ev, index, params) => {
    const band = bandOf(params);
    if (band) return silly(ev, band, index, params);
    return typeof calm === "function" ? calm(ev, index, params) : calm;
  };

/** One sixteenth note of the band, for `beat` events with { pulse, intensity, song } as in `track`. */
export const beat = either(track.beat, (ev, band) => {
  const intensity = num(ev, "intensity");
  const { at, key } = scoreOf(band, num(ev, "song"), intensity >= 3);
  const pulse = num(ev, "pulse");
  // Every time around is a semitone higher, up to a point.
  const higher = Math.min(4, Math.floor(pulse / at.length)) + key;
  return at[pulse % at.length].filter((p) => p.from <= intensity).map(({ from, ...cue }) => ({ ...up(cue, higher), music: true }));
});

const keyOf = (ev: SimEvent, band: Band) => scoreOf(band, num(ev, "song"), false).key;

/** Something short in the band's own voice. */
function shout(band: Band, note: number, seconds: number, gain: number, say = "bah"): SoundCue {
  if (band === "doowop") return { preset: "voice", say, note, seconds, gain, reverb: 0.2 };
  if (band === "cats") return { preset: "meow", note, seconds: Math.max(0.2, seconds), gain, reverb: 0.2 };
  return { preset: band, note, seconds, gain, reverb: 0.2 };
}

export const count = either(track.count, (ev, band) => {
  const note = [67, 69, 71][3 - num(ev, "n")] + keyOf(ev, band);
  return [shout(band, note, 0.2, 0.45), shout(band, note - 12, 0.2, 0.25), { preset: "kick", gain: 0.35 }];
});

export const go = either(track.go, (ev, band) => {
  const key = keyOf(ev, band);
  return [...[72, 76, 79].map((note) => shout(band, note + key, 0.4, 0.2, "wow")), { preset: "splash", gain: 0.2 }];
});

/** Someone is out: the band stops to laugh at them. `last` is when only the winner is left. */
export function flop(band: Band, note: number, last: boolean): SoundCue[] {
  const thump: SoundCue = { preset: "kick", gain: 0.7, reverb: 0.3 };
  if (last) return [thump, { preset: "splash", gain: 0.25 }, { preset: "slide", note: note + 24, seconds: 0.45, gain: 0.25 }];
  const fall = [0, -1, -2, -3];
  const lengths = [0.2, 0.2, 0.2, 0.65];
  const say = "wah";
  const wail = fall.map((d, i): SoundCue => ({
    ...(band === "doowop" ? { preset: "voice" as const, say: i === 3 ? "no" : say } : { preset: band === "cats" ? ("meow" as const) : ("trombone" as const) }),
    note: note + d, seconds: lengths[i], gain: 0.42, reverb: 0.2, delay: 0.12 + i * 0.22,
  }));
  return [{ hush: 1.45 }, thump, ...wail];
}

/** The end: everyone lands on the home chord, and someone honks. */
export const resolve = either(track.resolve, (ev, band) => {
  const key = keyOf(ev, band);
  return [
    { preset: "tuba", note: 48 + key, seconds: 0.5, gain: 0.3 },
    { preset: "kick", gain: 0.6 },
    { preset: "splash", gain: 0.25, reverb: 0.3 },
    ...[60, 64, 67, 72].map((note, i) => ({ ...shout(band, note + key, 0.9, 0.22, "yeah"), pan: (i - 1.5) * 0.35 }) as SoundCue),
    // Shave and a haircut would be too much. One honk is just right.
    { preset: "honk", note: 60 + key, gain: 0.4, delay: 1.35 },
  ];
});

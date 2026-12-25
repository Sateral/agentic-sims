/**
 * Bands of recorded instruments. The joke is in the tune and in who plays it, not in funny noises. Every band builds
 * up by itself while a video goes on, so that it never stands still, and jumps ahead when the video gets intense.
 */
import { createRng, track, type Instrument, type Rng, type SoundCue } from "@reels/core";
import type { Band } from "./band";
import { getTune, REST, type Chord, type TuneId } from "./tunes";

type Orchestra = "saloon" | "caper" | "wedding" | "drop";

const PROGRAM: Record<Orchestra, readonly Exclude<TuneId, "original">[]> = {
  saloon: ["entertainer", "cancan"],
  caper: ["mountain"],
  wedding: ["turkish", "cancan"],
  drop: ["turkish", "mountain"],
};

type Played = Extract<SoundCue, { instrument: Instrument }>;
/** Joins in from one level (0 to 3) up to another. */
type Part = Played & { from: number; to: number };

const SIXTEENTH = track.BEAT / 4;
/** Sixteenth notes after which a band goes up a level by itself: 8, 16 and 32 seconds. */
const GROWS = [64, 128, 256];
const LAST = 3;

const levelAt = (pulse: number, intensity: number) =>
  intensity >= 3 ? LAST : Math.max(intensity - 1, GROWS.filter((g) => pulse >= g).length);

interface Hit {
  at: number;
  length: number;
  pitch: number;
}
interface Sheet {
  length: number;
  melody: Hit[];
  /** One per beat; `again` when it is the chord of the beat before. */
  chords: (Chord & { again: boolean })[];
}

/** `speed` 2 plays the tune twice as fast, with the band still on the beat. */
function sheetOf(id: Exclude<TuneId, "original">, rng: Rng, fast: boolean): Sheet {
  const tune = getTune(id, 0, rng);
  // Tunes with sixteenth notes are fast enough already.
  const speed = fast && Math.min(...tune.notes.map((n) => n.beats)) >= 0.5 ? 2 : 1;
  const melody: Hit[] = [];
  let at = 0;
  for (const { pitch, beats } of tune.notes) {
    const length = (beats * 4) / speed;
    if (pitch !== REST) melody.push({ at, length, pitch });
    at += length;
  }
  const beats = tune.chords.flatMap((c) => Array.from({ length: c.beats }, () => c));
  const chords: Sheet["chords"] = [];
  for (let i = 0; i < at / 4; i++) {
    const chord = beats[(i * speed) % beats.length];
    const last = chords[i - 1];
    chords.push({ ...chord, again: last?.bass === chord.bass && last.pad.join() === chord.pad.join() && !last.again });
  }
  return { length: at, melody, chords };
}

/** The first `length` sixteenths of a tune, and then all of it. */
function twice(sheet: Sheet, length: number): Sheet {
  return {
    length: length + sheet.length,
    melody: [...sheet.melody.filter((n) => n.at < length), ...sheet.melody.map((n) => ({ ...n, at: n.at + length }))],
    chords: [...sheet.chords.slice(0, length / 4), ...sheet.chords],
  };
}

type Add = (at: number, levels: [from: number, to: number], instrument: Instrument, how?: Partial<Played>) => void;

const ALL: [number, number] = [0, 3];

/** The nearest chord note at least a third below. */
function below(note: number, pad: number[]): number {
  for (let n = note - 3; ; n--) if (pad.some((p) => (p - n) % 12 === 0)) return n;
}

/** Bass on the beat and the chord after it: the engine of most silly music. */
const oom = ({ bass, again }: Chord & { again: boolean }) => (again ? (bass > 42 ? bass - 5 : bass + 7) : bass);

const ARRANGE: Record<Orchestra, (sheet: Sheet, add: Add, rng: Rng) => number | void> = {
  // A piano in a silent film, and a small band that wakes up around it.
  saloon({ melody, chords, length }, add, rng) {
    for (const { at, length: long, pitch } of melody) {
      const seconds = Math.min(1.3, long * SIXTEENTH * 0.96);
      const accent = at % 4 === 0 ? 1 : at % 2 === 0 ? 0.92 : 0.84;
      add(at, ALL, "honkytonk", { note: pitch + 12, seconds, gain: 0.5 * accent, pan: 0.12, reverb: 0.12 });
      add(at, ALL, "honkytonk", { note: pitch, seconds, gain: 0.4 * accent, pan: 0.08, reverb: 0.12 });
      add(at, [1, 3], "clarinet", { note: pitch + 12, seconds: seconds * 0.8, gain: 0.2 * accent, pan: -0.4, reverb: 0.2 });
      add(at, [2, 3], "xylophone", { note: pitch + 24, gain: 0.2 * accent, pan: 0.45, reverb: 0.15 });
      add(at, [3, 3], "trumpet", { note: pitch, seconds: Math.min(0.5, seconds * 0.8), gain: 0.26 * accent, pan: -0.15, reverb: 0.2 });
      // Somebody always has an answer when the piano holds a note.
      if (long >= 5) {
        const chord = chords[Math.floor(at / 4) % chords.length].pad;
        const up = rng.next() < 0.5;
        [0, 1, 2].forEach((i) => add(at + 2 + i, [0, 3], i === 2 ? "muted" : "clarinet", { note: chord[up ? i : 2 - i] + 12, seconds: i === 2 ? 0.28 : 0.1, gain: i === 2 ? 0.34 : 0.26, pan: -0.45, reverb: 0.2 }));
      }
    }
    chords.forEach((chord, beat) => {
      const at = beat * 4;
      add(at, ALL, "tuba", { note: oom(chord) - (chord.bass > 45 ? 12 : 0), seconds: 0.19, gain: 0.55, pan: -0.1 });
      add(at, ALL, "honkytonk", { note: oom(chord), seconds: 0.2, gain: 0.26 });
      for (const note of chord.pad) add(at + 2, ALL, "honkytonk", { note, seconds: 0.13, gain: 0.17, pan: 0.05 });
      chord.pad.forEach((note, i) => add(at + 2, [2, 3], "muted", { note: note + (i ? 0 : 12), seconds: 0.1, gain: 0.1, pan: 0.4, reverb: 0.15 }));
      add(at, ALL, "kick", { gain: 0.6 });
      add(at + 2, ALL, "snare", { gain: beat % 2 ? 0.38 : 0.24, reverb: 0.1 });
      for (const n of [1, 3]) add(at + n, [1, 3], "hat", { gain: 0.2, pan: 0.3 });
      add(at + 2, [1, 3], "hat", { gain: 0.3, pan: 0.3 });
      if (beat % 2 === 1) add(at + 3, [1, 3], "block", { gain: 0.24, pan: 0.5 });
    });
    ending(length, add, "block");
  },

  // Someone tiptoes past, and by the end the whole orchestra runs after them.
  caper({ melody, chords, length }, add) {
    for (const { at, length: long, pitch } of melody) {
      const seconds = Math.min(1.2, long * SIXTEENTH * 0.72);
      const accent = at % 8 === 0 ? 1 : at % 4 === 0 ? 0.9 : 0.78;
      add(at, [0, 1], "bassoon", { note: pitch - 24, seconds: seconds * 0.8, gain: 0.42 * accent, pan: -0.2, reverb: 0.2 });
      add(at, ALL, "pizz", { note: pitch - 12, gain: 0.52 * accent, pan: 0.15, reverb: 0.22 });
      add(at, [1, 3], "pizz", { note: pitch, gain: 0.42 * accent, pan: 0.3, reverb: 0.22 });
      add(at, [1, 3], "clarinet", { note: pitch, seconds: seconds * 0.7, gain: 0.24 * accent, pan: -0.3, reverb: 0.22 });
      add(at, [2, 3], "strings", { note: pitch, seconds: Math.max(0.12, seconds), gain: 0.34 * accent, pan: 0.25, reverb: 0.25 });
      add(at, [2, 3], "trumpet", { note: pitch - 12, seconds: Math.max(0.1, seconds * 0.8), gain: 0.3 * accent, pan: -0.1, reverb: 0.25 });
      add(at, [2, 3], "xylophone", { note: pitch + 12, gain: 0.24 * accent, pan: 0.5, reverb: 0.2 });
      add(at, [3, 3], "piccolo", { note: pitch + 12, seconds: Math.max(0.1, seconds * 0.8), gain: 0.2 * accent, pan: -0.5, reverb: 0.25 });
      add(at, [3, 3], "trombone", { note: pitch - 24, seconds: Math.max(0.1, seconds * 0.8), gain: 0.3 * accent, pan: 0.1, reverb: 0.25 });
    }
    chords.forEach((chord, beat) => {
      const at = beat * 4;
      const low = chord.bass > 45 ? chord.bass - 12 : chord.bass;
      add(at, ALL, "pizz", { note: oom({ ...chord, bass: low }), gain: 0.5, pan: -0.15, reverb: 0.15 });
      chord.pad.forEach((note, i) => add(at + 2, ALL, "pizz", { note, gain: 0.2, pan: (i - 1) * 0.4, reverb: 0.2 }));
      add(at, [1, 3], "tuba", { note: oom({ ...chord, bass: low }), seconds: 0.16, gain: 0.4 });
      chord.pad.forEach((note, i) => add(at + 2, [2, 3], "horn", { note, seconds: 0.12, gain: 0.17, pan: (i - 1) * 0.3, reverb: 0.25 }));
      if (beat % 2 === 0) add(at, [2, 3], "timpani", { note: low, gain: 0.44, reverb: 0.2 });
      if (beat % 4 === 0) add(at, [0, 1], "triangle", { gain: 0.4, pan: 0.5, reverb: 0.3 });
      add(at + 2, [0, 1], "castanets", { gain: beat % 2 ? 0.3 : 0.18, pan: 0.45, reverb: 0.15 });
      for (const n of [0, 1, 2, 3]) add(at + n, [1, 3], "orchsnare", { gain: n === 2 ? 0.32 : 0.14, pan: -0.25, reverb: 0.2 });
      if (beat % 2 === 0) add(at, [1, 3], "bassdrum", { gain: 0.62, reverb: 0.2 });
      if (beat % 2 === 1) add(at, [3, 3], "cymbal", { gain: 0.26, reverb: 0.2 });
    });
    ending(length, add, "orchsnare");
  },

  // Mozart at a wedding where nobody goes home.
  wedding({ melody, chords, length }, add) {
    for (const { at, length: long, pitch } of melody) {
      const seconds = Math.min(1.2, long * SIXTEENTH * 0.85);
      const accent = at % 4 === 0 ? 1 : at % 2 === 0 ? 0.92 : 0.82;
      const pad = chords[Math.floor(at / 4) % chords.length].pad;
      // A short note from just below before each longer one: how a klezmer clarinet laughs.
      if (long >= 2) add(at, ALL, "clarinet", { note: pitch - 1, seconds: 0.03, gain: 0.3, pan: -0.15, delay: -0.035 });
      add(at, ALL, "clarinet", { note: pitch, seconds, gain: 0.56 * accent, pan: -0.15, reverb: 0.15 });
      add(at, [1, 3], "accordion", { note: pitch - 12, seconds, gain: 0.26 * accent, pan: 0.3, reverb: 0.12 });
      if (long >= 2) add(at, [1, 3], "trumpet", { note: below(pitch, pad), seconds: seconds * 0.8, gain: 0.26 * accent, pan: 0.25, reverb: 0.2 });
      add(at, [2, 3], "trumpet", { note: pitch, seconds: seconds * 0.8, gain: 0.3 * accent, pan: 0.05, reverb: 0.2 });
      add(at, [3, 3], "piccolo", { note: pitch + 12, seconds: seconds * 0.8, gain: 0.2 * accent, pan: -0.5, reverb: 0.2 });
      add(at, [3, 3], "xylophone", { note: pitch + 12, gain: 0.2 * accent, pan: 0.5, reverb: 0.15 });
    }
    chords.forEach((chord, beat) => {
      const at = beat * 4;
      const low = chord.bass > 45 ? chord.bass - 12 : chord.bass;
      add(at, ALL, "tuba", { note: oom({ ...chord, bass: low }), seconds: 0.18, gain: 0.6, pan: -0.05 });
      add(at, [2, 3], "trombone", { note: oom({ ...chord, bass: low }) + 12, seconds: 0.15, gain: 0.26, pan: 0.15 });
      chord.pad.forEach((note, i) => add(at + 2, ALL, "accordion", { note: note + (i === 0 ? 12 : 0), seconds: 0.11, gain: 0.2, pan: 0.3 + i * 0.1 }));
      add(at, ALL, "bassdrum", { gain: beat % 2 ? 0.52 : 0.72, reverb: 0.1 });
      add(at + 2, ALL, "tambourine", { gain: 0.52, pan: -0.4 });
      for (const n of [1, 3]) add(at + n, [1, 3], "tambourine", { gain: 0.24, pan: -0.4 });
      add(at + 2, [1, 3], "snare", { gain: 0.36, reverb: 0.12 });
      for (const n of [1, 3]) add(at + n, [2, 3], "snare", { gain: 0.17 });
      if (beat % 2 === 0) add(at, [2, 3], "cymbal", { gain: 0.24, pan: 0.2, reverb: 0.15 });
    });
    ending(length, add, "snare");
  },

  // Very polite chamber music, until the bass arrives.
  drop(sheet, add) {
    // The first line of the tune, a breath with the run into it, and then the same again, but not polite at all.
    const lead = sheet.melody[0].at > 0 ? 8 : 0;
    const line = 32 + lead;
    const { melody, chords, length } = twice(sheet, line);
    const falls = line + lead;
    const polite: [number, number] = [0, 2];
    const loud = (at: number, from = 0): [number, number] => [at < falls ? LAST : from, LAST];
    for (const { at, length: long, pitch } of melody) {
      const seconds = Math.min(1.2, long * SIXTEENTH * 0.8);
      const accent = at % 4 === 0 ? 1 : at % 2 === 0 ? 0.9 : 0.8;
      if (at < falls) {
        add(at, polite, "honkytonk", { note: pitch, seconds, gain: 0.62 * accent, pan: -0.1, reverb: 0.3 });
        add(at, polite, "pizz", { note: pitch, gain: 0.42 * accent, pan: 0.2, reverb: 0.3 });
      }
      add(at, loud(at), "bell", { note: pitch, gain: 0.4 * accent, pan: 0.08, reverb: 0.1 });
      add(at, loud(at), "bell", { note: pitch - 12, gain: 0.24 * accent, pan: -0.15, reverb: 0.1 });
      add(at, loud(at, 2), "strings", { note: pitch, seconds, gain: 0.24 * accent, pan: 0.4, reverb: 0.3 });
      add(at, loud(at, 3), "trumpet", { note: pitch, seconds: seconds * 0.8, gain: 0.26 * accent, pan: -0.3, reverb: 0.2 });
    }
    chords.forEach((chord, beat) => {
      const at = beat * 4;
      const half = (beat - falls / 4) & 3;
      const low = chord.bass > 45 ? chord.bass - 12 : chord.bass;
      if (at < line) {
        add(at, polite, "pizz", { note: oom({ ...chord, bass: low }) + 12, gain: 0.36, pan: -0.2, reverb: 0.25 });
        chord.pad.forEach((note, i) => add(at + 2, polite, "pizz", { note, gain: 0.16, pan: (i - 1) * 0.4, reverb: 0.25 }));
      }
      // The kick and the sub always land together.
      for (const n of [[0, 3], [2], [0, 3], [2]][half]) {
        add(at + n, loud(at), "kick808", { gain: 1.1 });
        add(at + n, loud(at), "sub", { note: low - (low > 40 ? 12 : 0) + (half === 3 ? 12 : 0), seconds: n === 0 ? 0.32 : 0.36, gain: 0.32 });
      }
      if (half % 2 === 1) {
        add(at, loud(at), "clap808", { gain: 0.62, reverb: 0.15 });
        add(at, loud(at, 2), "snare808", { gain: 0.36 });
      }
      for (const n of [0, 2]) add(at + n, loud(at), "hat808", { gain: n ? 0.5 : 0.34, pan: 0.25 });
      for (const n of [1, 3]) add(at + n, loud(at, 1), "hat808", { gain: 0.26, pan: 0.25 });
      add(at + 2, loud(at, 3), "openhat808", { gain: 0.36, pan: -0.25 });
    });
    for (let n = 1; n <= 8; n++) add(falls - n, polite, "snare808", { gain: 0.36 - n * 0.035, reverb: 0.15 });
    add(falls, ALL, "crash", { gain: 0.36, reverb: 0.25 });
    for (let at = falls + 64; at + 32 < length; at += 64) add(at, ALL, "crash", { gain: 0.2, reverb: 0.2 });
    return length;
  },
};

/** A roll into every eighth bar, and a crash as it starts over. */
function ending(length: number, add: Add, roll: Instrument): void {
  for (let at = 64; at <= length; at += 64) {
    for (const n of [4, 3, 2, 1]) add(at - n, ALL, roll, { gain: 0.34 - n * 0.045, reverb: 0.15 });
    add(at % length, [1, 3], "crash", { gain: 0.2, pan: -0.2, reverb: 0.2 });
  }
}

interface Score {
  at: Part[][];
  /** Semitones from C. */
  key: number;
}

const scores = new Map<string, Score>();
function scoreOf(band: Orchestra, song: number, fast: boolean): Score {
  const id = `${band}:${song}:${fast}`;
  let score = scores.get(id);
  if (!score) {
    const rng = createRng(song, band);
    const tune = rng.pick(PROGRAM[band]);
    const key = rng.int(-3, 1);
    const loose = createRng(song, "loose");
    const parts: { when: number; part: Part }[] = [];
    const sheet = sheetOf(tune, rng, fast);
    const length = ARRANGE[band](sheet, (when, [from, to], instrument, how) => {
      // Nobody in a real band is exactly on time.
      parts.push({ when, part: { instrument, ...how, delay: (how?.delay ?? 0) + loose.range(0, 0.007), from, to } });
    }, rng) ?? sheet.length;
    const at: Part[][] = Array.from({ length }, () => []);
    for (const { when, part } of parts) at[when % length].push(part);
    scores.set(id, (score = { key, at }));
  }
  return score;
}

interface Member {
  instrument: Instrument;
  octave: number;
}
/** Up to four soloists; the first also speaks for the band. */
const MEMBERS: Record<Orchestra, Member[]> = {
  saloon: [{ instrument: "honkytonk", octave: 0 }, { instrument: "tuba", octave: -2 }, { instrument: "clarinet", octave: 0 }, { instrument: "xylophone", octave: 1 }],
  caper: [{ instrument: "pizz", octave: 0 }, { instrument: "bassoon", octave: -2 }, { instrument: "clarinet", octave: 0 }, { instrument: "xylophone", octave: 1 }],
  wedding: [{ instrument: "clarinet", octave: 0 }, { instrument: "tuba", octave: -2 }, { instrument: "accordion", octave: 0 }, { instrument: "trumpet", octave: 0 }],
  drop: [{ instrument: "bell", octave: 0 }, { instrument: "sub", octave: -3 }, { instrument: "honkytonk", octave: 0 }, { instrument: "trumpet", octave: 0 }],
};
const PADS: Record<Orchestra, Instrument> = { saloon: "honkytonk", caper: "pizz", wedding: "accordion", drop: "strings" };

/** "Shave and a haircut, two bits", in beats. Everyone knows how it ends, so nobody leaves before it does. */
const HAIRCUT: [beat: number, note: number][] = [[0, 72], [1, 67], [1.5, 67], [2, 69], [3, 67], [5, 71], [6, 72]];
const HAIRCUT_BEAT = 0.27;

const orchestra = (id: Orchestra, title: string): Band => {
  const { instrument: voice } = MEMBERS[id][0];
  const thump: SoundCue = { instrument: id === "drop" ? "kick808" : "bassdrum", gain: 0.8, reverb: 0.3 };
  return {
    title,
    tunes: PROGRAM[id],
    key: (song) => scoreOf(id, song, false).key,
    play(song, pulse, intensity) {
      const level = levelAt(pulse, intensity);
      const { at, key } = scoreOf(id, song, level === LAST);
      // Every time around is a semitone higher, up to a point.
      const higher = Math.min(4, Math.floor(pulse / at.length)) + key;
      return at[pulse % at.length]
        .filter((p) => p.from <= level && level <= p.to)
        .map(({ from, to, ...cue }) => (cue.note === undefined ? cue : { ...cue, note: cue.note + higher }));
    },
    member(who, note, seconds) {
      const { instrument, octave } = MEMBERS[id][who % 4];
      return { instrument, note: note + 12 * octave, seconds };
    },
    pad: (note, seconds) => ({ instrument: PADS[id], note, seconds: Math.min(1.2, seconds) }),
    count: (key) => [{ instrument: voice, note: 67 + key, seconds: 0.2, gain: 0.5, reverb: 0.2 }, { instrument: "block", gain: 0.5 }],
    go: (key) => [
      ...[60, 67, 72, 76].map((note): SoundCue => ({ instrument: voice, note: note + key, seconds: 0.3, gain: 0.3, reverb: 0.2 })),
      { instrument: "crash", gain: 0.24 },
    ],
    lead: (key, pan) => [
      { instrument: "glock", note: 91 + key, gain: 0.2, pan, reverb: 0.25 },
      { instrument: "glock", note: 96 + key, gain: 0.24, pan, reverb: 0.25, delay: 0.07 },
    ],
    flop(key, last) {
      if (last) return [thump, { instrument: "crash", gain: 0.35, reverb: 0.2 }];
      // One muted trumpet is sorry for them.
      const wail = [0.2, 0.2, 0.2, 0.8].flatMap((seconds, i): SoundCue[] => {
        const how = { seconds, reverb: 0.25, delay: 0.14 + i * 0.22 };
        return [{ instrument: "muted", note: 67 + key - i, gain: 0.6, ...how }, { instrument: "trombone", note: 55 + key - i, gain: 0.4, ...how }];
      });
      return [{ hush: 1.5 }, thump, ...wail];
    },
    finish: (key) => haircut(voice, key, HAIRCUT, 0),
    // The first part is left to the simulation.
    tag: (key, delay) => haircut(voice, key, HAIRCUT.slice(-2).map(([beat, note]) => [beat - 5, note]), delay),
  };
};

function haircut(voice: Instrument, key: number, tune: typeof HAIRCUT, delay: number): SoundCue[] {
  return tune.flatMap(([beat, note], i): SoundCue[] => {
    const end = i === tune.length - 1;
    const how = { delay: delay + beat * HAIRCUT_BEAT, reverb: 0.2 };
    const seconds = end ? 0.35 : 0.14;
    return [
      { instrument: "trumpet", note: note + key, seconds, gain: 0.4, ...how },
      { instrument: voice, note: note + key, seconds, gain: 0.5, ...how },
      { instrument: "tuba", note: note + key - 24, seconds: 0.16, gain: 0.5, ...how },
      { instrument: "snare", gain: end ? 0.4 : 0.25, ...how },
      ...(end ? [{ instrument: "crash", gain: 0.3, ...how } as const, { instrument: "bassdrum", gain: 0.6, ...how } as const] : []),
    ];
  });
}

export const ORCHESTRAS = {
  saloon: orchestra("saloon", "Silent film piano"),
  caper: orchestra("caper", "Sneaky orchestra"),
  wedding: orchestra("wedding", "Wedding band"),
  drop: orchestra("drop", "Classical, then the drop"),
};

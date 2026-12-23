import { createRng, type SimEvent, type SoundCue } from "@reels/core";

interface Song {
  /** Semitones added to every note. */
  key: number;
  /** One bar per chord. */
  chords: { root: number; notes: number[] }[];
  bassLine: number[];
  /** Steps through chord tones; 3 to 5 are the same tones an octave up. */
  arpeggio: number[];
}

const Am = { root: 45, notes: [57, 60, 64] };
const C = { root: 48, notes: [55, 60, 64] };
const Dm = { root: 50, notes: [57, 62, 65] };
const Em = { root: 40, notes: [55, 59, 64] };
const F = { root: 41, notes: [53, 57, 60] };
const G = { root: 43, notes: [55, 59, 62] };
const PROGRESSIONS = [
  [Am, F, C, G],
  [C, G, Am, F],
  [Am, Em, F, G],
  [F, G, Am, C],
  [Dm, F, Am, G],
  [C, Am, F, G],
];
const BASS_LINES = [
  [0, 6, 10],
  [0, 3, 8, 11],
  [0, 8, 14],
  [0, 6, 8, 14],
];
const ARPEGGIOS = [
  [0, 2, 3, 1, 4, 2, 3, 5],
  [0, 1, 2, 3, 4, 3, 2, 1],
  [3, 2, 0, 2, 4, 2, 0, 1],
  [0, 3, 1, 4, 2, 5, 1, 3],
  [5, 3, 2, 4, 2, 1, 3, 0],
];
const PAN = [-0.45, 0.45];

/** Every video gets its own backing track, built from the `song` number carried by each event. */
function songOf(ev: SimEvent): Song {
  const rng = createRng(Number(ev.data?.song ?? 0), "song");
  return { key: rng.int(-4, 4), chords: rng.pick(PROGRESSIONS), bassLine: rng.pick(BASS_LINES), arpeggio: rng.pick(ARPEGGIOS) };
}

const pulseOf = (ev: SimEvent) => Number(ev.data?.pulse ?? 0);
// Finishes and lead changes use the notes of the current chord, so they land in tune.
const chordAt = (song: Song, pulse: number) => {
  const { root, notes } = song.chords[Math.floor(pulse / 16) % song.chords.length];
  return { root: root + song.key, notes: notes.map((n) => n + song.key) };
};

/** One sixteenth note of backing track. Intensity 0 is the calm after a win, 3 the final sprint. */
export function beat(ev: SimEvent): SoundCue[] {
  const pulse = pulseOf(ev);
  const intensity = Number(ev.data?.intensity ?? 0);
  const at = pulse % 16;
  const song = songOf(ev);
  const { root, notes: chord } = chordAt(song, pulse);
  const cues: SoundCue[] = [];

  if (at === 0) {
    chord.forEach((note, i) => cues.push({ preset: "pad", note, gain: 0.13, pan: (i - 1) * 0.5, reverb: 0.3 }));
  }
  if (song.bassLine.includes(at)) {
    cues.push({ preset: "bass", note: root, gain: at === 0 ? 0.28 : 0.2 });
  }
  if (intensity >= 1) {
    if (at % (intensity >= 2 ? 4 : 8) === 0) cues.push({ preset: "kick", gain: 0.36 });
    if (at % 4 === 2) cues.push({ preset: "hat", note: 60 + (at % 3), gain: 0.16, pan: 0.2 });
  }
  if (intensity >= 2 && at % 8 === 4) cues.push({ preset: "snap", gain: 0.26, reverb: 0.25 });

  // Eighth notes, then sixteenths for the sprint.
  if (intensity === 3 || at % 2 === 0) {
    const step = song.arpeggio[(intensity === 3 ? pulse : pulse / 2) % song.arpeggio.length];
    const note = chord[step % 3] + 12 * (Math.floor(step / 3) + 1);
    const accent = at % 4 === 0 ? 1 : 0.7;
    cues.push({ preset: "keys", note, gain: 0.12 * accent, pan: step % 2 ? 0.3 : -0.3, reverb: 0.35 });
  }
  return cues;
}

/** A racer takes the lead: two quick chord notes from that racer's side. */
export function lead(ev: SimEvent): SoundCue[] {
  const racer = Number(ev.data?.racer ?? 0);
  const chord = chordAt(songOf(ev), pulseOf(ev)).notes;
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: PAN[racer], reverb: 0.5 }));
}

/** A racer gets out: a full chord for the winner, smaller ones for the rest. */
export function found(ev: SimEvent): SoundCue[] {
  const won = Number(ev.data?.place ?? 1) === 1;
  const racer = Number(ev.data?.racer ?? 0);
  const chord = chordAt(songOf(ev), pulseOf(ev)).notes;
  const notes = won ? [...chord.map((n) => n + 12), chord[0] + 24, chord[2] + 24] : chord.map((n) => n + 12);
  const cues: SoundCue[] = notes.map((note) => ({
    preset: "keys", note, gain: won ? 0.12 : 0.09, pan: PAN[racer] * 0.6, reverb: 0.7,
  }));
  if (won) cues.push({ preset: "kick", gain: 0.36 }, { preset: "chime", note: chord[0] + 24, gain: 0.05, reverb: 0.6 });
  return cues;
}

export function count(ev: SimEvent): SoundCue[] {
  return [{ preset: "keys", note: 69 + songOf(ev).key, gain: 0.3, reverb: 0.3 }, { preset: "kick", gain: 0.3 }];
}

export function go(ev: SimEvent): SoundCue[] {
  const { key } = songOf(ev);
  return [69, 76, 81].map((note) => ({ preset: "keys", note: note + key, gain: 0.22, reverb: 0.5 }));
}

/** Everyone is out: resolve to the major home chord and let it ring. */
export function resolve(ev: SimEvent): SoundCue[] {
  const { key } = songOf(ev);
  return [
    { preset: "bass", note: 48 + key, gain: 0.28 },
    ...[60, 64, 67].map((note): SoundCue => ({ preset: "pad", note: note + key, gain: 0.16, reverb: 0.4 })),
    ...[72, 76, 79, 84].map((note): SoundCue => ({ preset: "keys", note: note + key, gain: 0.11, reverb: 0.7 })),
  ];
}

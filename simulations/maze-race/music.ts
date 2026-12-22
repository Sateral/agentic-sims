import type { SimEvent, SoundCue } from "@reels/core";

// One bar per chord: Am, F, C, G. Every sound in the race uses the notes of the
// current chord, so finishes and lead changes land in tune with the music.
const CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [55, 60, 64],
  [55, 59, 62],
];
const ROOTS = [45, 41, 48, 43];
const BASS_LINE = [0, 6, 10];
/** Steps through chord tones; 3 to 5 are the same tones an octave up. */
const ARPEGGIO = [0, 2, 3, 1, 4, 2, 3, 5];
const PAN = [-0.45, 0.45];

const pulseOf = (ev: SimEvent) => Number(ev.data?.pulse ?? 0);
const chordAt = (pulse: number) => CHORDS[Math.floor(pulse / 16) % CHORDS.length];

/** One sixteenth note of backing track. Intensity 0 is the calm after a win, 3 the final sprint. */
export function beat(ev: SimEvent): SoundCue[] {
  const pulse = pulseOf(ev);
  const intensity = Number(ev.data?.intensity ?? 0);
  const at = pulse % 16;
  const chord = chordAt(pulse);
  const cues: SoundCue[] = [];

  if (at === 0) {
    chord.forEach((note, i) => cues.push({ preset: "pad", note, gain: 0.13, pan: (i - 1) * 0.5, reverb: 0.3 }));
  }
  if (BASS_LINE.includes(at)) {
    cues.push({ preset: "bass", note: ROOTS[Math.floor(pulse / 16) % ROOTS.length], gain: at === 0 ? 0.36 : 0.27 });
  }
  if (intensity >= 1) {
    if (at % (intensity >= 2 ? 4 : 8) === 0) cues.push({ preset: "kick", gain: 0.42 });
    if (at % 4 === 2) cues.push({ preset: "hat", note: 60 + (at % 3), gain: 0.16, pan: 0.2 });
  }
  if (intensity >= 2 && at % 8 === 4) cues.push({ preset: "snap", gain: 0.26, reverb: 0.25 });

  // Eighth notes, then sixteenths for the sprint.
  if (intensity === 3 || at % 2 === 0) {
    const step = ARPEGGIO[(intensity === 3 ? pulse : pulse / 2) % ARPEGGIO.length];
    const note = chord[step % 3] + 12 * (Math.floor(step / 3) + 1);
    const accent = at % 4 === 0 ? 1 : 0.7;
    cues.push({ preset: "keys", note, gain: 0.12 * accent, pan: step % 2 ? 0.3 : -0.3, reverb: 0.35 });
  }
  return cues;
}

/** A racer takes the lead: two quick chord notes from that racer's side. */
export function lead(ev: SimEvent): SoundCue[] {
  const racer = Number(ev.data?.racer ?? 0);
  const chord = chordAt(pulseOf(ev));
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: PAN[racer], reverb: 0.5 }));
}

/** A racer gets out: a full chord for the winner, smaller ones for the rest. */
export function found(ev: SimEvent): SoundCue[] {
  const won = Number(ev.data?.place ?? 1) === 1;
  const racer = Number(ev.data?.racer ?? 0);
  const chord = chordAt(pulseOf(ev));
  const notes = won ? [...chord.map((n) => n + 12), chord[0] + 24, chord[2] + 24] : chord.map((n) => n + 12);
  const cues: SoundCue[] = notes.map((note) => ({
    preset: "keys", note, gain: won ? 0.26 : 0.13, pan: PAN[racer] * 0.6, reverb: 0.7,
  }));
  if (won) cues.push({ preset: "kick", gain: 0.7 }, { preset: "chime", note: chord[0] + 24, gain: 0.1, reverb: 0.6 });
  return cues;
}

export function count(): SoundCue[] {
  return [{ preset: "keys", note: 69, gain: 0.3, reverb: 0.3 }, { preset: "kick", gain: 0.3 }];
}

export function go(): SoundCue[] {
  return [69, 76, 81].map((note) => ({ preset: "keys", note, gain: 0.22, reverb: 0.5 }));
}

/** Everyone is out: resolve to C major and let it ring. */
export function finish(): SoundCue[] {
  return [
    { preset: "bass", note: 48, gain: 0.35 },
    ...[60, 64, 67].map((note): SoundCue => ({ preset: "pad", note, gain: 0.16, reverb: 0.4 })),
    ...[72, 76, 79, 84].map((note): SoundCue => ({ preset: "keys", note, gain: 0.16, reverb: 0.7 })),
  ];
}

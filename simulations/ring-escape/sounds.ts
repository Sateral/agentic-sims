import type { SimEvent, SoundCue } from "@reels/core";
import { bounceTune, either, member } from "@reels/tunes";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);

// Each bounce plays the next note of a looping I-V-vi-IV arpeggio in C major.
const CHORDS = [
  [60, 64, 67, 72],
  [55, 59, 62, 67],
  [57, 60, 64, 69],
  [53, 57, 60, 65],
];
const PATTERN = [0, 1, 2, 3, 2, 1, 2, 3];
// Escapes climb a pentatonic scale, so the pitch rises as the ball gets out.
const PENTA = [0, 2, 4, 7, 9];
const climb = (ring: number) => 67 + PENTA[ring % 5] + 12 * (Math.floor(ring / 5) % 3);

const loudness = (ev: SimEvent) => Math.min(0.75, 0.35 + (num(ev, "speed") || 800) / 4000);

/** In silly music each bounce is the next note of a famous tune, so people wait to hear it finish. */
export const bounce = either(calmBounce, (ev, band, i, params) => {
  const pitch = bounceTune(band, Number(params.song ?? 0), i);
  const cues: SoundCue[] = [{ ...member(band, 0, pitch, 0.2), gain: 0.7 * loudness(ev), reverb: 0.12 }];
  // The rest of the band falls in as the ball gets further out.
  if (num(ev, "ring") >= 4) cues.push({ ...member(band, 1, pitch, 0.16), gain: 0.3 * loudness(ev), pan: -0.3 });
  if (num(ev, "ring") >= 9) cues.push({ preset: "kick", gain: 0.45 * loudness(ev) });
  return cues;
});

function calmBounce(ev: SimEvent, i: number): SoundCue {
  const chord = CHORDS[Math.floor(i / PATTERN.length) % CHORDS.length];
  return { preset: "marimba", note: chord[PATTERN[i % PATTERN.length]] + 12, gain: loudness(ev) };
}

export const escape = either(
  (ev) => [
    { preset: "shatter", gain: 0.45 },
    { preset: "chime", note: climb(num(ev, "ring")), gain: 0.5 },
  ],
  (ev) => [
    { preset: "shatter", gain: 0.2 },
    { preset: "slide", note: climb(num(ev, "ring")) + 7, seconds: 0.25, gain: 0.3 },
  ],
);

export const finish = either(
  () => [72, 76, 79, 84].map((note) => ({ preset: "chime", note, gain: 0.45 })),
  (_, band) => [
    ...[72, 76, 79].map((note, i): SoundCue => ({ ...member(band, 0, note, 0.9), gain: 0.3, pan: (i - 1) * 0.4, reverb: 0.3 })),
    { preset: "splash", gain: 0.3 },
    { preset: "honk", note: 60, gain: 0.45, delay: 1.3 },
  ],
);

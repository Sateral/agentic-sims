import { defineSimulation, type SoundCue } from "@reels/core";
import { fit, init, isFinished, params, step, vary } from "./logic";
import { view } from "./view";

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

export default defineSimulation({
  id: "ring-escape",
  name: "Ring escape",
  description: "A ball bounces inside spinning rings and breaks each one it slips out of.",
  params,
  vary,
  fit,
  // Smaller gaps make a run longer.
  pace: { param: "gapDeg", values: [14, 17, 20, 25, 45, 60, 80, 100, 120] },
  // Two balls break rings faster, so without `keep` they would win nearly every time.
  casting: { dull: 0.33, keep: ["balls"] },
  video: { maxSeconds: 60, tailSeconds: 2.5 },
  init,
  step,
  isFinished,
  standings: (s) => [{ name: "Rings broken", score: s.broken / s.rings.length }],
  view,
  hooks: [
    "Can it escape {rings} rings?",
    "Will the ball make it out?",
    "{rings} rings. One ball.",
    "Wait for the last ring...",
  ],
  sounds: {
    bounce: (ev, i): SoundCue => {
      const chord = CHORDS[Math.floor(i / PATTERN.length) % CHORDS.length];
      const note = chord[PATTERN[i % PATTERN.length]] + 12;
      const speed = Number(ev.data?.speed ?? 800);
      return { preset: "marimba", note, gain: Math.min(0.75, 0.35 + speed / 4000) };
    },
    escape: (ev): SoundCue[] => {
      const ring = Number(ev.data?.ring ?? 0);
      const note = 67 + PENTA[ring % 5] + 12 * (Math.floor(ring / 5) % 3);
      return [
        { preset: "shatter", gain: 0.45 },
        { preset: "chime", note, gain: 0.5 },
      ];
    },
    finish: (): SoundCue[] => [72, 76, 79, 84].map((note) => ({ preset: "chime", note, gain: 0.45 })),
  },
});

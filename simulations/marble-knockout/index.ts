import { defineSimulation } from "@reels/core";
import { TEETH } from "./course";
import { fit, init, isFinished, params, step, vary } from "./logic";
import * as sounds from "./sounds";
import { MARBLES, view } from "./view";

// Tunes and their backing come from ../marble-round, so that folder has to stay.
export default defineSimulation({
  id: "marble-knockout",
  name: "Marble knockout",
  description: "Marbles tumble down a field of posts, playing a tune as they bounce, while a wall of teeth chases them.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 1.4 },
  finishWindow: [17, 38],
  init,
  step,
  isFinished,
  // How far each marble is ahead of the teeth.
  standings: (s) =>
    s.marbles.map((m, i) => ({ ...MARBLES[i], score: Math.max(0, Math.min(1, (m.y - s.scroll - TEETH) / 1500)), out: m.out })),
  view,
  ownsHook: true,
  hooks: ["Pick a marble", "Which one survives?", "Only one makes it", "Don't get eaten"],
  sounds: {
    note: sounds.note,
    chord: sounds.chord,
    out: sounds.out,
    run: sounds.run,
    clack: sounds.clack,
  },
});

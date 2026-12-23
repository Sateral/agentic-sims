import { defineSimulation } from "@reels/core";
import { init, isFinished, params, step, vary } from "./logic";
import * as sounds from "./sounds";
import { view } from "./view";

// Tunes and their backing come from ../marble-round, so that folder has to stay.
export default defineSimulation({
  id: "marble-knockout",
  name: "Marble knockout",
  description: "Marbles play a tune while a wall of teeth chases them. The last one left finishes it.",
  params,
  vary,
  video: { maxSeconds: 59, tailSeconds: 2.5 },
  finishWindow: [15, 45],
  init,
  step,
  isFinished,
  view,
  ownsHook: true,
  hooks: ["Pick a marble", "Which one survives?", "Only one makes it", "Don't get eaten"],
  sounds: {
    note: sounds.note,
    chord: sounds.chord,
    out: sounds.out,
    run: sounds.run,
    kick: { preset: "kick", gain: 0.3 },
    hat: { preset: "hat", gain: 0.12 },
    snap: { preset: "snap", gain: 0.2, reverb: 0.2 },
  },
});

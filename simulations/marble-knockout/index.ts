import { defineSimulation } from "@reels/core";
import { chord, run } from "@reels/tunes";
import { TEETH } from "./course";
import { fit, init, isFinished, params, step, vary } from "./logic";
import * as sounds from "./sounds";
import { MARBLES, view } from "./view";

export default defineSimulation({
  id: "marble-knockout",
  name: "Marble knockout",
  description: "Marbles tumble down a field of posts, playing a tune as they bounce, to a floor with one seat too few. A wall of teeth eats whoever is left over.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 1.4 },
  finishWindow: [22, 38],
  casting: { dull: 0.5 },
  init,
  step,
  isFinished,
  // How far each marble is ahead of the teeth. In a seat nothing can happen to it.
  standings: (s) =>
    s.marbles.map((m, i) => ({
      name: MARBLES[i].name,
      color: MARBLES[i].bright,
      score: m.seated ? 1 : Math.max(0, Math.min(1, (m.y - s.scroll - TEETH) / 1500)),
      out: m.out,
    })),
  view,
  ownsHook: true,
  hooks: ({ rules, marbles }) => [
    "Pick a marble",
    "Which one survives?",
    "Only one makes it",
    rules === "seats" ? `${marbles} marbles, ${marbles - 1} seat${marbles > 2 ? "s" : ""}` : "Don't get eaten",
  ],
  sounds: {
    note: sounds.note,
    chord,
    out: sounds.out,
    run,
    clack: sounds.clack,
    seat: sounds.seat,
    open: sounds.open,
    beat: sounds.beat,
  },
});

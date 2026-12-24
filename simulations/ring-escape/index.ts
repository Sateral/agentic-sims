import { defineSimulation } from "@reels/core";
import { fit, init, isFinished, params, step, vary } from "./logic";
import * as sounds from "./sounds";
import { view } from "./view";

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
  sounds: { bounce: sounds.bounce, escape: sounds.escape, finish: sounds.finish },
});

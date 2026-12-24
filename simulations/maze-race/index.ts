import { defineSimulation } from "@reels/core";
import { beat, count, go, resolve } from "@reels/tunes";
import { ALGORITHM_NAMES } from "./algorithms";
import { fit, init, isFinished, params, step, vary } from "./logic";
import * as music from "./music";
import { LOOKS, view } from "./view";

export default defineSimulation({
  id: "maze-race",
  name: "Maze race",
  description: "Two search algorithms race through the same maze, one square per tick.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 2.5 },
  init,
  step,
  isFinished,
  standings: (s) => s.racers.map((r) => ({ name: r.name, color: LOOKS[r.id].color, score: r.place ? 1 : 1 - r.best / s.stepsLeft[s.start] })),
  view,
  finishWindow: [15, 24],
  // At 0 one racer leads from start to end, which is about one race in eight.
  casting: { dull: 0.01, keep: ["first", "second"] },
  ownsHook: true,
  hooks: ({ first, second }) => {
    const [a, b] = [ALGORITHM_NAMES[first], ALGORITHM_NAMES[second]];
    return ["Which one gets out first?", "Pick a winner before it starts", `${a} or ${b}?`, `Can ${a} beat ${b}?`, `Can ${b} beat ${a}?`];
  },
  sounds: {
    count,
    go,
    beat,
    lead: music.lead,
    found: music.found,
    resolve,
  },
});

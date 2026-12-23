import { defineSimulation, track } from "@reels/core";
import { ALGORITHM_NAMES } from "./algorithms";
import { fit, init, isFinished, params, step, vary } from "./logic";
import * as music from "./music";
import { view } from "./view";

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
  view,
  finishWindow: [15, 24],
  ownsHook: true,
  hooks: ({ first, second }) => {
    const [a, b] = [ALGORITHM_NAMES[first], ALGORITHM_NAMES[second]];
    return ["Which one gets out first?", "Pick a winner before it starts", `${a} or ${b}?`, `Can ${a} beat ${b}?`, `Can ${b} beat ${a}?`];
  },
  sounds: {
    count: track.count,
    go: track.go,
    beat: track.beat,
    lead: music.lead,
    found: music.found,
    resolve: track.resolve,
  },
});

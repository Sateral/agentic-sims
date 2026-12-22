import { defineSimulation } from "@reels/core";
import { init, isFinished, params, step, vary } from "./logic";
import * as music from "./music";
import { view } from "./view";

export default defineSimulation({
  id: "maze-race",
  name: "Maze race",
  description: "Two search algorithms race through the same maze, one square per tick.",
  params,
  vary,
  video: { maxSeconds: 59, tailSeconds: 2.5 },
  init,
  step,
  isFinished,
  view,
  finishWindow: [15, 24],
  ownsHook: true,
  hooks: [
    "Which one gets out first?",
    "Pick a winner before it starts",
    "Same maze, same speed. Who wins?",
  ],
  sounds: {
    count: music.count,
    go: music.go,
    beat: music.beat,
    lead: music.lead,
    found: music.found,
    finish: music.finish,
  },
});

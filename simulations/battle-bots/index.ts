import { defineSimulation } from "@reels/core";
import { beat } from "@reels/tunes";
import { BOTS } from "./bots";
import { fit, init, isFinished, params, step, vary } from "./logic";
import { bump, clash, hit, mend, out, own, win } from "./sounds";
import { view } from "./view";

export default defineSimulation({
  id: "battle-bots",
  name: "Battle bots",
  description: "Steel bots with an axe, a sword, a gun and a laser fight in a closed arena until one is left. Now and then something stupid comes in and gets in the way.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 2.4 },
  finishWindow: [28, 46],
  casting: { dull: 0.3, keep: ["bots", "first", "second", "third", "fourth"] },
  init,
  step,
  isFinished,
  standings: ({ fight }) =>
    fight.bots.map(({ kind, health }) => ({ name: kind.name, color: kind.color, score: health / fight.health, out: health <= 0 })),
  view,
  ownsHook: true,
  hooks: ({ bots, first, second }) =>
    bots === 2
      ? [`${BOTS[first].name} vs ${BOTS[second].name}`, "Pick your bot", "Only one survives", "Who takes this?"]
      : ["Last bot standing", "Pick your bot", "Only one survives", "Who takes this?"],
  sounds: { beat, hit, clash, bump, out, mend, win, ...own },
});

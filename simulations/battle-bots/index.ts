import { defineSimulation } from "@reels/core";
import { beat } from "@reels/tunes";
import { fit, init, isFinished, params, step, vary } from "./logic";
import { bump, clash, hit, ofBots, out, win } from "./sounds";
import { view } from "./view";

export default defineSimulation({
  id: "battle-bots",
  name: "Battle bots",
  description: "Steel bots with an axe, a sword, a gun and a laser fight in a closed arena until one is left.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 2.4 },
  finishWindow: [11, 34],
  casting: { dull: 0.2, keep: ["first", "second", "third", "fourth"] },
  init,
  step,
  isFinished,
  standings: ({ fight }) =>
    fight.bots.map(({ kind, health }) => ({ name: kind.name, color: kind.color, score: health / fight.health, out: health <= 0 })),
  view,
  ownsHook: true,
  hooks: ["Last bot standing", "Pick your bot", "Only one survives", "Who takes this?"],
  sounds: { beat, hit, clash, bump, out, win, ...ofBots },
});

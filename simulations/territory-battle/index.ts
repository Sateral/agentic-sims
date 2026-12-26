import { defineSimulation } from "@reels/core";
import { beat, count, go, resolve } from "@reels/tunes";
import { fighterOf, wears } from "./fighters";
import { breakout, crack } from "./breakout";
import { init, isFinished, step } from "./logic";
import { attacksOf, castOf, fit, params, vary } from "./settings";
import * as sounds from "./sounds";
import { view } from "./view";
import { weaponOf, weaponSounds } from "./weapons";

export default defineSimulation({
  id: "territory-battle",
  name: "Territory battle",
  description: "Fighters that each move their own way paint over each other in a circle. Whoever holds too little land is out, until one owns it all.",
  params,
  vary,
  fit,
  video: { maxSeconds: 59, tailSeconds: 2.5 },
  init,
  step,
  isFinished,
  standings: (s) => {
    const worn = wears(s.fighters.map((f) => f.id));
    return s.fighters.map((f, i) => ({ name: f.name, color: fighterOf(worn[i]).colors.bright, score: f.land / s.board.tiles.length, out: f.outAt >= 0 }));
  },
  view,
  finishWindow: [34, 50],
  casting: { dull: 0.3, keep: ["fighters", "walls"] },
  ownsHook: true,
  hooks: (p) => {
    const names = castOf(p).map((id) => fighterOf(id).name);
    if (p.cats) return ["Wait for the cat", "The cat picks on the leader", "Who survives the cat?", ...names.map((n) => `Can ${n} survive the cat?`)];
    // Only what really happens is promised.
    const weapons = attacksOf(p);
    if (p.walls === "break") return ["This circle won't hold them", "Wait for the circle to break", "The circle breaks. Then it gets serious", ...names.map((n) => `Can ${n} survive outside the circle?`)];
    if (weapons.length) return [`${p.fighters} fighters, ${weapons.length} weapons, 1 winner`, "Nobody is safe", ...weapons.flatMap((id) => weaponOf(id).hooks), ...names.map((n) => `Can ${n} survive this?`)];
    return ["Who takes the circle?", "Last one standing wins", "Pick one before it starts", `${p.fighters} fighters, 1 circle`, ...names.map((n) => `Can ${n} survive this?`)];
  },
  sounds: {
    count,
    go,
    beat,
    lead: sounds.lead,
    rampage: sounds.rampage,
    out: sounds.out,
    flood: sounds.flood,
    crack,
    breakout,
    clatter: sounds.clatter,
    resolve,
    ...weaponSounds,
  },
});

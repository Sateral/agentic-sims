/** Finds the battle that a video shows. */
import { maths, type Rng } from "@reels/core";
import { fight, shuffle, type Battle } from "./battle";
import type { Board } from "./board";
import { attacksOf, castOf, SLOTS, type Params } from "./settings";

/**
 * Starting spots to try when looking for a good battle on a coarse board without weapons, as in the oldest videos.
 * Everywhere else there is one battle for each seed, and `casting` skips the dull ones.
 */
const ATTEMPTS = 60;
const FINE = 4000;
/** Tries after which any winner is fine, so that every choice of settings still gives a video. */
const GIVE_UP = 300;

/** Lower is better, 0 is a battle with everything. Every number comes from the battle itself. */
function score(b: Battle, tiles: number): number {
  const end = b.knockouts[b.knockouts.length - 1];
  const gaps = b.knockouts.map((t, i) => (t - (b.knockouts[i - 1] ?? 0)) / end);
  // The knockouts should come one at a time, with a real duel before the last one.
  let s = gaps.reduce((sum, gap) => sum + Math.max(0, 0.14 - gap) * 4, 0);
  s += 0.3 * Math.max(0, 2 - b.leadChanges);
  // The winner should have been behind.
  s += 8 * Math.max(0, 0.04 - b.deficit / tiles);
  // Every weapon should find a real battle, and not come right on top of a knockout.
  s += 2 * (b.schedule.length - b.strikes.length);
  for (const { turn, lost } of b.strikes) {
    s += 6 * Math.max(0, 0.06 - Math.min(...b.knockouts.map((t) => Math.abs(t - turn))) / end);
    s += 5 * Math.max(0, 0.1 - lost / tiles);
  }
  return s;
}

/** The last battle that was looked for. The dashboard plays the same one several times, and finding it takes seconds. */
let latest: { key: string; battle: Battle } | null = null;

/** The battle for these settings and this luck, played to its end. */
export function findBattle(p: Params, board: Board, rng: Rng): Battle {
  const ids = castOf(p);
  const wanted = p.winner === "any" ? -1 : SLOTS.indexOf(p.winner);
  // The first number stands for the seed.
  let turned = rng.range(0, Math.PI * 2);
  const key = JSON.stringify([turned, ids, wanted, p.size, attacksOf(p), p.cats, p.taken, p.duel, p.lines, p.rampages]);
  if (latest?.key === key) return latest.battle;
  const middle = (p.size - 1) / 2;
  let best: Battle | null = null;
  let least = Infinity;
  const attempts = board.tiles.length < FINE && !attacksOf(p).length ? ATTEMPTS : 1;
  for (let i = 0; !best || (i < attempts && least > 0.25); i++) {
    if (i > 0) turned = rng.range(0, Math.PI * 2);
    const places = shuffle(ids.map((_, k) => k), rng);
    const out = rng.range(0.5, 0.75) * middle;
    const starts = places.map((k) => {
      const angle = turned + (k * Math.PI * 2) / ids.length;
      return Math.round(middle + out * maths.sin(angle)) * p.size + Math.round(middle + out * maths.cos(angle));
    });
    const battle = fight(board, ids, starts, rng.fork(`battle${i}`), i < GIVE_UP ? wanted : -1, {
      weapons: attacksOf(p), cats: p.cats, safe: p.taken === "safe", surges: p.duel === "surges",
      rampages: p.rampages === "on", thick: p.lines === "thick",
    });
    if (!battle) continue;
    const s = score(battle, board.tiles.length);
    if (s < least) [least, best] = [s, battle];
  }
  latest = { key, battle: best };
  return best;
}

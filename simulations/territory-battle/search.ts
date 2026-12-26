/** Finds the battle that a video shows. */
import { maths, type Rng } from "@reels/core";
import { fight, shuffle, type Battle } from "./battle";
import { makeBoard, makeBreakable, type Board } from "./board";
import { attacksOf, castOf, SLOTS, type Params } from "./settings";

/**
 * Starting spots to try when looking for a good battle on a coarse board where nothing strikes or breaks, as in the oldest videos.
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

/** A battle, the circle it starts in, and what that opens up to if it is to break. */
interface Found {
  battle: Battle;
  board: Board;
  open: Board | null;
}

/** The last battle that was looked for. The dashboard plays the same one several times, and finding it takes seconds. */
let latest: { key: string; found: Found } | null = null;

/** The battle for these settings and this luck, played to its end. */
export function findBattle(p: Params, screen: { width: number; height: number }, rng: Rng): Found {
  const ids = castOf(p);
  const wanted = p.winner === "any" ? -1 : SLOTS.indexOf(p.winner);
  // The first number stands for the seed.
  let turned = rng.range(0, Math.PI * 2);
  const key = JSON.stringify([turned, ids, wanted, p.size, attacksOf(p), p.cats, p.taken, p.duel, p.lines, p.rampages, p.walls, screen]);
  if (latest?.key === key) return latest.found;
  const { board, open } = p.walls === "break" ? makeBreakable(p.size, screen) : { board: makeBoard(p.size), open: null };
  const { columns, rows } = board;
  const middle = (p.size - 1) / 2;
  let best: Battle | null = null;
  let least = Infinity;
  const attempts = board.area < FINE && !attacksOf(p).length && !open ? ATTEMPTS : 1;
  for (let i = 0; !best || (i < attempts && least > 0.25); i++) {
    if (i > 0) turned = rng.range(0, Math.PI * 2);
    const places = shuffle(ids.map((_, k) => k), rng);
    const out = rng.range(0.5, 0.75) * middle;
    const starts = places.map((k) => {
      const angle = turned + (k * Math.PI * 2) / ids.length;
      const [x, y] = [maths.cos(angle), maths.sin(angle)].map((way) => Math.round(middle + out * way));
      return (y + (rows - p.size) / 2) * columns + x + (columns - p.size) / 2;
    });
    const battle = fight(board, ids, starts, rng.fork(`battle${i}`), i < GIVE_UP ? wanted : -1, {
      weapons: attacksOf(p), cats: p.cats, safe: p.taken === "safe", surges: p.duel === "surges",
      rampages: p.rampages === "on", thick: p.lines === "thick", open,
    });
    if (!battle) continue;
    const s = score(battle, board.area);
    if (s < least) [least, best] = [s, battle];
  }
  latest = { key, found: { battle: best, board, open } };
  return latest.found;
}

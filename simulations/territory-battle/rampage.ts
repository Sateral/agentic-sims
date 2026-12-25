/**
 * Now and then a fighter goes on a rampage and paints much faster for a moment. Without them everyone grows at the same
 * speed, and for a third of the video nobody is ahead. Who rampages and when is luck: nobody is helped or held back.
 */
import type { Rng } from "@reels/core";

export interface Rampage {
  fighter: number;
  /** The first turn, and the turn on which it is over. */
  from: number;
  until: number;
}

/** Tiles a fighter paints on each of its turns while it rampages. */
export const RAMPAGE_TILES = 4;
/** How long one lasts, and how long it is quiet before the next, in turns per tile. */
const LASTS = [0.035, 0.06] as const;
const QUIET = [0.03, 0.14] as const;

/** Call the result once per turn, with whoever is still in. It says who is on a rampage, or -1, and adds each one to `all`. */
export function makeRampages(tiles: number, all: Rampage[], rng: Rng): (turn: number, alive: number[]) => number {
  const wait = () => Math.round(tiles * rng.range(...QUIET));
  let next = wait();
  return (turn, alive) => {
    const last = all.at(-1);
    if (last && turn < last.until) {
      if (alive.includes(last.fighter)) return last.fighter;
      last.until = turn;
      next = turn + wait();
    }
    if (turn < next) return -1;
    // Not the same one twice in a row, so that every rampage is news.
    const fighter = rng.pick(alive.filter((i) => i !== last?.fighter));
    const until = turn + Math.round(tiles * rng.range(...LASTS));
    all.push({ fighter, from: turn, until });
    next = until + wait();
    return fighter;
  };
}

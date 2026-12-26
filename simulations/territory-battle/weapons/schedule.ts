import type { Rng } from "@reels/core";
import type { WeaponId } from "./index";

/** When each weapon strikes, if the battle lasts that long. */
export type Schedule = { turn: number; weapon: WeaponId }[];

/** Everything here is in turns per tile of the circle. Between these two, a strike can come at any time, but not right after another. */
const EARLIEST = 0.1;
const LATEST = 0.8;
const APART = 0.13;
/** How long the bar waits after each strike, so that everybody can recover. */
const GRACE = 0.1;
/** Videos from before there were weapons have a cat that always comes at the same times. */
const OLD_CATS: Record<number, number[]> = { 0: [], 1: [0.3], 2: [0.21, 0.5] };

export const oldCats = (cats: number, area: number): Schedule => OLD_CATS[cats].map((share) => ({ turn: Math.round(share * area), weapon: "cat" }));

/** Leaves the times to luck. The weapons keep their order. */
export function planStrikes(weapons: WeaponId[], area: number, rng: Rng): Schedule {
  const free = LATEST - EARLIEST - (weapons.length - 1) * APART;
  const times = weapons.map(() => rng.range(0, free)).sort((a, b) => a - b);
  return weapons.map((weapon, k) => ({ turn: Math.round((EARLIEST + times[k] + k * APART) * area), weapon }));
}

/** The turn that counts for the bar. */
export const barTurn = (turn: number, schedule: Schedule, area: number) =>
  schedule.reduce((left, strike) => left - Math.min(GRACE * area, Math.max(0, turn - strike.turn)), turn);

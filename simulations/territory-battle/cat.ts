import type { Rng } from "@reels/core";
import { FREE, type Board } from "./board";

/**
 * A giant cat paw that swats tiles off the board, aimed at the leader. It takes two swats, one across and one
 * back. The arm turns around a shoulder outside the screen, so the paw moves along arcs.
 * Lengths are in circle radii, seen from the middle of the circle.
 */
export interface Visit {
  turn: number;
  /** Who was in the lead and gets swatted. */
  target: number;
  /** Tiles it loses to this visit. */
  lost: number;
  shoulder: { x: number; y: number };
  swats: Swat[];
}

export interface Swat {
  /** How far the paw is from the shoulder. */
  reach: number;
  /** Angles around the shoulder where the paw lands and lets go. */
  from: number;
  to: number;
}

/** Width of the paw. */
export const PAW = 0.42;
export const SWAT_SECONDS = 0.42;
/** Between the two swats. */
export const PAUSE = 0.1;
/** Seconds the battle waits for both swats. */
export const VISIT_SECONDS = 1;
/** Outside the screen from every side the arm may come from. */
const SHOULDER = 2.6;
/** Half the length of a swat. */
const HALF = 0.62;
/** How far each swat is from the middle of the two; they overlap a little. */
const OFFSET = 0.18;

/** When the visits come, in turns per tile, and how long the bar waits after each so that everybody can recover. */
const SCHEDULE: Record<number, number[]> = { 0: [], 1: [0.3], 2: [0.21, 0.5] };
const GRACE = 0.1;

export const visitTurns = (visits: number, tiles: number) => SCHEDULE[visits].map((share) => Math.round(share * tiles));

/** The turn that counts for the bar. */
export const barTurn = (turn: number, visits: number, tiles: number) =>
  visitTurns(visits, tiles).reduce((left, at) => left - Math.min(GRACE * tiles, Math.max(0, turn - at)), turn);

/** How far along a swat the paw is after a share `t` of its time, and the other way round. */
export const swatProgress = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const swatTime = (progress: number) => Math.acos(1 - 2 * progress) / Math.PI;

/** A tile the paw reaches `at` seconds into a visit, on its first or second swat. */
export interface Hit {
  tile: number;
  at: number;
  swat: number;
}

/** Where each tile of the board is, seen from a shoulder. */
function around(board: Board, shoulder: Visit["shoulder"], tiles = board.tiles): { tile: number; reach: number; angle: number }[] {
  const radius = board.width / 2;
  return tiles.map((tile) => {
    const x = ((tile % board.width) + 0.5) / radius - 1 - shoulder.x;
    const y = (Math.floor(tile / board.width) + 0.5) / radius - 1 - shoulder.y;
    return { tile, reach: Math.hypot(x, y), angle: Math.atan2(y, x) };
  });
}

/** How far along its way (0 to 1) a swat passes over a place, or -1 if it does not. */
function passes(swat: Swat, reach: number, angle: number): number {
  if (Math.abs(reach - swat.reach) > PAW / 2) return -1;
  let turned = angle - swat.from;
  while (turned > Math.PI) turned -= 2 * Math.PI;
  while (turned < -Math.PI) turned += 2 * Math.PI;
  const progress = turned / (swat.to - swat.from);
  return progress <= 1 ? progress : -1;
}

/** The tiles a visit clears, in the order the paw reaches them. */
export function swatted(board: Board, { shoulder, swats }: Visit): Hit[] {
  const hits: Hit[] = [];
  for (const { tile, reach, angle } of around(board, shoulder)) {
    for (let swat = 0; swat < swats.length; swat++) {
      const progress = passes(swats[swat], reach, angle);
      if (progress < 0) continue;
      hits.push({ tile, swat, at: swat * (SWAT_SECONDS + PAUSE) + swatTime(progress) * SWAT_SECONDS });
      break;
    }
  }
  return hits.sort((a, b) => a.at - b.at);
}

/** About how many tiles are looked at to compare swats. A fine board has far more than it takes to tell. */
const SAMPLE = 2000;

/** Aims for the leader's land, and prefers swats that leave everybody more than `needed` tiles. */
export function aim(board: Board, owner: Int8Array, land: number[], target: number, needed: number, turn: number, rng: Rng): Visit {
  const every = Math.ceil(board.tiles.length / SAMPLE);
  const looked = board.tiles.filter((tile, k) => k % every === 0 && owner[tile] !== FREE);
  let best: Visit | null = null;
  let most = -Infinity;
  // Any side but the top, where the arm would hide who has how much.
  const sides = Array.from({ length: 4 }, () => rng.range(-0.25, Math.PI + 0.25));
  const first = rng.pick([-1, 1]);
  for (const side of sides) {
    const shoulder = { x: SHOULDER * Math.cos(side), y: SHOULDER * Math.sin(side) };
    const taken = around(board, shoulder, looked);
    for (let reach = SHOULDER - 0.75; reach <= SHOULDER + 0.75; reach += 0.15) {
      for (const shift of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const angle = side + Math.PI + shift / reach;
        const swat = (r: number, way: number): Swat => ({ reach: r, from: angle - (way * HALF) / r, to: angle + (way * HALF) / r });
        const swats = [swat(reach + OFFSET, first), swat(reach - OFFSET, -first)];
        const lost = land.map(() => 0);
        for (const at of taken) if (swats.some((one) => passes(one, at.reach, at.angle) >= 0)) lost[owner[at.tile]] += every;
        // Losing a whole piece of land is a shock; clearing free tiles is not. Nobody should go out by a paw alone.
        const doomed = land.filter((l, i) => l > needed && l - lost[i] <= needed * 1.1).length;
        const value = lost[target] - 0.3 * lost.reduce((a, b) => a + b, -lost[target]) - 1000 * doomed;
        if (value > most) [most, best] = [value, { turn, target, lost: 0, shoulder, swats }];
      }
    }
  }
  best!.lost = swatted(board, best!).filter(({ tile }) => owner[tile] === target).length;
  return best!;
}

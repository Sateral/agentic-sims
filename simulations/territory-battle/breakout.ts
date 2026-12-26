/**
 * In some videos the circle does not hold: its wall cracks, bursts, and everyone fights over the whole screen. When that
 * happens is luck. It comes by itself, so nobody is helped or held back.
 */
import { maths, type Rng, type SimEvent, type SoundCue } from "@reels/core";
import { either } from "@reels/tunes";
import type { Board } from "./board";
import type { Schedule } from "./weapons/schedule";
import type { Spot } from "./weapons/weapon";

/** Seconds before it breaks at which the cracks run on, a little further each time, and at which that can be seen coming. */
export const CRACKS = [-2.6, -1.75, -1.05, -0.5, -0.2];
export const WARNING = 2.8;
/** Seconds the battle holds its breath when it breaks. */
export const BURST = 0.25;

/** A crack in the ground outside, seen from the middle of the circle and in circle radii. */
export interface Crack {
  /** Where it starts in the wall, as an angle. */
  angle: number;
  /** The bends of its way outwards. */
  points: Spot[];
  /** Side roads, each from one of the bends. */
  forks: { from: number; points: Spot[] }[];
}

export interface Breakout {
  turn: number;
  cracks: Crack[];
}

/** Between these two it can come at any time, in turns per tile of the circle. */
const EARLIEST = 0.2;
const LATEST = 0.5;
/** How far it stays from the strike of a weapon, so that viewers get to see both. */
const APART = 0.1;
const TRIES = 30;
/** How many cracks there are, how far the longest one runs, and how many parts it has. */
const PLACES = 34;
const LONGEST = 0.95;
export const PARTS = 9;

export function planBreakout(schedule: Schedule, area: number, rng: Rng): Breakout {
  const room = (turn: number) => Math.min(...schedule.map((strike) => Math.abs(strike.turn - turn)));
  let best = -1;
  for (let k = 0; k < TRIES && (best < 0 || room(best) < APART * area); k++) {
    const turn = Math.round(rng.range(EARLIEST, LATEST) * area);
    if (best < 0 || room(turn) > room(best)) best = turn;
  }
  return { turn: best, cracks: Array.from({ length: PLACES }, (_, k) => makeCrack(((k + rng.range(0, 0.7)) / PLACES) * Math.PI * 2, rng)) };
}

const onwards = ({ x, y }: Spot, way: number, step: number): Spot => ({ x: x + step * maths.cos(way), y: y + step * maths.sin(way) });

function makeCrack(angle: number, rng: Rng): Crack {
  const long = LONGEST * rng.range(0.35, 1);
  const points = [onwards({ x: 0, y: 0 }, angle, 1)];
  for (let k = 0; k < PARTS; k++) {
    // It wanders, but always outwards.
    points.push(onwards(points[k], angle + rng.range(-0.75, 0.75), (long / PARTS) * rng.range(0.6, 1.4)));
  }
  const forks = [2, 4, 6].map((from) => {
    const way = angle + rng.sign() * rng.range(0.5, 1.2);
    const reach = long * rng.range(0.07, 0.22);
    const half = onwards(points[from], way + rng.range(-0.4, 0.4), reach);
    return { from, points: [points[from], half, onwards(half, way, reach)] };
  });
  return { angle, points, forks };
}

/** Whose land is inside the wall in some direction, or FREE. */
export function besideWall({ columns, rows, width }: Board, owner: Int8Array, angle: number): number {
  const [x, y] = [maths.cos(angle), maths.sin(angle)].map((way) => way * (width / 2 - 2));
  return owner[Math.round(y + (rows - 1) / 2) * columns + Math.round(x + (columns - 1) / 2)];
}

/** When the wall bursts, whoever is behind a crack shoots out along it, over so many tiles per turn. */
export const JET_TILES = 3;
/** Half the width of such a jet, as a share of that of the circle. */
const JET = 1 / 150;

/** The tiles that a crack goes over, in order. Some of them may lie outside the screen. */
export function tilesOf({ points, forks }: Crack, { columns, rows, width }: Board): number[] {
  const found = new Set<number>();
  const half = Math.round(width * JET);
  for (const line of [points, ...forks.map((fork) => fork.points)]) {
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]];
      const steps = Math.ceil(maths.hypot(b.x - a.x, b.y - a.y) * width);
      for (let i = 0; i <= steps; i++) {
        const column = Math.round(((a.x + ((b.x - a.x) * i) / steps) * width) / 2 + (columns - 1) / 2);
        const row = Math.round(((a.y + ((b.y - a.y) * i) / steps) * width) / 2 + (rows - 1) / 2);
        for (let y = row - half; y <= row + half; y++) {
          for (let x = Math.max(0, column - half); x <= Math.min(columns - 1, column + half); x++) found.add(y * columns + x);
        }
      }
    }
  }
  return [...found];
}

/** There is more than twice as much to paint outside, so everyone paints this many tiles where it was one, */
const FASTER = 3;
/** and even more in the rush for the new land, which lasts so many turns per tile of the circle. */
const RUSHING = 6;
const RUSH = 0.05;
export const paceAfter = (turns: number, area: number) => (turns <= RUSH * area ? RUSHING : FASTER);

const howFar = (ev: SimEvent) => Number(ev.data?.crack ?? 0) / CRACKS.length;

/** The wall cracks, louder each time. */
export const crack = (ev: SimEvent): SoundCue[] => [
  { preset: "shatter", note: 60 + Number(ev.data?.crack ?? 0), gain: 0.12 + 0.2 * howFar(ev), reverb: 0.2 },
  { preset: "kick", gain: 0.25 + 0.35 * howFar(ev) },
];

const BLOW: SoundCue[] = [
  { hush: 0.9 },
  { preset: "boom", note: 32, seconds: 1.8, gain: 0.45, reverb: 0.3 },
  { preset: "kick", gain: 0.4 },
  { preset: "shatter", note: 70, gain: 0.4, pan: -0.5, reverb: 0.3 },
  { preset: "shatter", note: 75, gain: 0.35, pan: 0.5, delay: 0.07, reverb: 0.3 },
  { preset: "whoosh", gain: 0.4, delay: 0.3, reverb: 0.3 },
];

/** It bursts. A band stops dead, and something slides down after it. */
export const breakout = either(() => BLOW, () => [...BLOW, { preset: "slide", note: 84, seconds: -0.9, gain: 0.16, delay: 0.15 }]);

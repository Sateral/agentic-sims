/**
 * What a weapon is. Each one is a single file in this folder that says where it strikes, which tiles go and when,
 * how it looks and how it sounds. The battle, the clock, the picture and the settings only know this contract, so
 * adding a weapon means writing its file and naming it in `index.ts`. README.md in the folder above shows how.
 *
 * Lengths are in circle radii and seen from the middle of the circle. Times are in seconds since the weapon
 * strikes, and negative before that.
 */
import { maths, type Rng, type SoundRule, type ViewContext } from "@reels/core";
import { FREE, type Board } from "../board";

export interface Spot {
  x: number;
  y: number;
}

/** The battle at the moment a weapon is aimed. */
export interface Sight {
  board: Board;
  /** Who owns each tile, FREE if nobody does. */
  owner: Int8Array;
  /** Tiles of each fighter. */
  land: number[];
  /** The fighter it is meant for. */
  target: number;
  /** Tiles a fighter needs to stay in. */
  needed: number;
}

/** A tile that goes. */
export interface Hit {
  tile: number;
  /** At most the weapon's `seconds`. */
  at: number;
  /** The direction it flies off to, as an angle. */
  push: number;
  /** For how long the ground then burns, in turns per tile of the board. Nobody can paint burning ground. */
  burn?: number;
}

/** Something to hear or feel at a certain time. */
export interface Moment {
  at: number;
  /** One of the weapon's `sounds`. */
  sound?: string;
  /** -1 (left) to 1 (right). */
  pan?: number;
  /** How far the whole circle jumps, in pixels. */
  shake?: number;
}

/** What a weapon draws on. In both layers the middle of the circle is at 0, 0. */
export interface Scene {
  pixi: ViewContext<unknown>["pixi"];
  /** Lies on the board and shakes with it, below the tiles that fly off. */
  ground: InstanceType<ViewContext<unknown>["pixi"]["Container"]>;
  /** Above everything but text. */
  sky: InstanceType<ViewContext<unknown>["pixi"]["Container"]>;
  /** Pixels per circle radius. */
  radius: number;
  /** The edges of the screen, in pixels from the middle of the circle. */
  edge: { left: number; right: number; top: number; bottom: number };
  dark: boolean;
}

export interface Weapon<Plan = any> {
  /** In the settings, and in what the video says about it. */
  name: string;
  /** Goes for whoever has the most land, or leaves it to luck. */
  picks: "leader" | "anyone";
  /** How long the battle holds its breath. The picture may go on for longer. */
  seconds: number;
  /** How long before it strikes it can be seen coming. */
  warning: number;
  /** Whether what it knocks off glows. */
  hot?: boolean;
  /** For a weapon that leaves the ground molten: the seconds until it has gone dark. */
  cools?: number;
  /** Headline while it is coming, if any, and once it strikes. */
  alert?: string;
  news(target: string): string;
  /** Captions for a video in which it strikes. */
  hooks: string[];
  /** Decides where to strike. All luck comes from `rng`. */
  aim(sight: Sight, rng: Rng): Plan;
  /** The tiles that go, whoever they belong to, in order of time. Must follow from the plan alone. */
  hits(board: Board, plan: Plan): Hit[];
  /** In order of time. */
  moments(plan: Plan): Moment[];
  /** Names must differ from those of other weapons. */
  sounds: Record<string, SoundRule>;
  /** Called once. What it returns draws one moment, from nothing but the plan and the time; without a plan it draws nothing. */
  view(scene: Scene): (plan: Plan | null, time: number) => void;
}

/** Checks a weapon while keeping the type of its plan. */
export const defineWeapon = <Plan>(weapon: Weapon<Plan>): Weapon<Plan> => weapon;

/** Where a tile is. */
export function spotOf(board: Board, tile: number): Spot {
  const radius = board.width / 2;
  return { x: ((tile % board.width) + 0.5) / radius - 1, y: (Math.floor(tile / board.width) + 0.5) / radius - 1 };
}

/** Every tile for which `hit` has an answer, in order of time. */
export function collect(board: Board, hit: (spot: Spot, tile: number) => Omit<Hit, "tile"> | null): Hit[] {
  const hits: Hit[] = [];
  for (const tile of board.tiles) {
    const found = hit(spotOf(board, tile), tile);
    if (found) hits.push({ tile, ...found });
  }
  return hits.sort((a, b) => a.at - b.at);
}

/** Tries to find a place inside someone's land rather than on a scrap of it. */
const TRIES = 8;

/** A place in the target's land, by luck: of a few, the one with the most of that land within `reach`. */
export function placeIn({ board, owner, target }: Sight, reach: number, rng: Rng): Spot {
  const own = board.tiles.filter((tile) => owner[tile] === target);
  if (!own.length) return { x: 0, y: 0 };
  // A sample is enough to compare places.
  const looked = own.filter((_, k) => k % Math.ceil(own.length / 400) === 0).map((tile) => spotOf(board, tile));
  let best = { x: 0, y: 0 };
  let most = -1;
  for (let i = 0; i < TRIES; i++) {
    const spot = spotOf(board, rng.pick(own));
    const near = looked.filter((other) => maths.hypot(other.x - spot.x, other.y - spot.y) < reach).length;
    if (near > most) [most, best] = [near, spot];
  }
  return best;
}

/** Luck that depends on nothing but `k` and `salt`: 0 to 1. For details that no plan needs to know about. */
export function scatter(k: number, salt = 0): number {
  // Whole numbers only: a sine differs in its last digits between Node and browsers.
  let h = Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(Math.round(salt * 1000) + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

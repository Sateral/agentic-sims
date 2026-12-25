/**
 * What a fighter is. Each one is a single file in this folder that says how it looks and which tile it paints next.
 * The rules, the settings and the picture only know this contract, so adding a fighter means writing its file and
 * naming it in `index.ts`. README.md in the folder above shows how.
 */
import type { Rng } from "@reels/core";
import type { Board } from "../board";

/** The battle as one fighter sees it while it fights. Tiles it asks about are "targets" if it can paint them now. */
export interface Field {
  board: Board;
  /** Where it starts. */
  start: number;
  /** The luck of the battle, shared by all fighters. */
  rng: Rng;
  /** Luck of its own, for things it plans ahead. Ask once. */
  ownLuck: () => Rng;
  /** Whether those who draw lines draw thick ones, which are easier to follow. */
  thick: boolean;
  /** A random direction, from 0 to 3. */
  facing: number;
  turn: () => number;
  isFree: (tile: number) => boolean;
  isTarget: (tile: number) => boolean;
  /** The targets next to a tile. */
  targets: (tile: number) => number[];
  hasTarget: (tile: number) => boolean;
  /** Whether nothing next to a tile is left to paint, now or later, or the tile is no longer its own. */
  isDone: (tile: number) => boolean;
  /** The first turn on which something next to a tile can be painted. */
  readyAt: (tile: number) => number;
  /** How far each tile is from this one. Always the same table for the same tile. */
  distancesTo: (tile: number) => Float64Array;
  /** Where the rival with the most land started, or the middle of the circle once there is none. */
  strongestStart: () => number;
  /** A random tile of the rival with the most land, or -1. */
  strongestTile: () => number;
}

/** A fighter in the middle of a battle. */
export interface Mind {
  /** Hears of each tile of its own that may have something to paint next to it. */
  add: (tile: number) => void;
  /** Hears when a tile may have become done, */
  doubt?: (tile: number) => void;
  /** and when something next to a tile of its own changed. */
  wake?: (tile: number) => void;
  /** The target it paints next, or -1 if there is none right now. */
  choose: () => number;
}

export interface Fighter {
  name: string;
  /** Two words on how it moves, shown below its name. */
  style: string;
  /** Its colour in each look of the video. Keep it: viewers know fighters by it. */
  colors: { embers: number; graphite: number; bright: number; dark: number };
  /** Whether text on its colour has to be dark in the bright look. */
  darkText?: boolean;
  /** The fighter whose colour it shares. It wears a spare one when both fight. */
  twin?: string;
  /** Whether it fights in automatic videos. For those that anyone can tell apart by how they move. */
  automatic: boolean;
  /** Whether it leaves tiles all over the place. Those are swallowed by the land around them. */
  scatters?: boolean;
  /** Called once for each battle. Everything it remembers belongs in here. */
  enter: (field: Field) => Mind;
}

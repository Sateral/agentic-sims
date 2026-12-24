import type { Rng } from "@reels/core";
import { distance, FREE, type Board } from "./board";
import { aim, barTurn, swatted, visitTurns, type Visit } from "./cat";

export const ALGORITHMS = ["bfs", "dfs", "random", "hunter", "spiral", "rim"] as const;
export type AlgorithmId = (typeof ALGORITHMS)[number];

export const ALGORITHM_NAMES: Record<AlgorithmId, string> = {
  bfs: "BFS",
  dfs: "DFS",
  random: "Random",
  hunter: "Hunter",
  spiral: "Spiral",
  rim: "Rim",
};

/** Instead of a tile: the fighter went out, or the cat came for it. */
export const OUT = -1;
export const CAT = -2;

/** Something that happened in a battle: a fighter painted a tile, or one of the above. */
export interface Move {
  turn: number;
  fighter: number;
  tile: number;
}

export interface Battle {
  starts: number[];
  moves: Move[];
  visits: Visit[];
  winner: number;
  /** Turn of each knockout. */
  knockouts: number[];
  /** Turn on which the winner owns every tile. */
  turns: number;
  leadChanges: number;
  /** Tiles the winner was behind the leader when the first fighter went out. */
  deficit: number;
}

interface Fighter {
  id: AlgorithmId;
  alive: boolean;
  land: number;
  /** Tiles that may have a neighbour left to paint. What an algorithm takes from this list is all that sets it apart. */
  open: number[];
  listed: Uint8Array;
  start: number;
  /** Direction of the last move, for the spiral. */
  facing: number;
}

/**
 * Share of the board a fighter needs to stay in. It starts rising after a while and reaches a half,
 * which two fighters cannot both hold more than, so every battle ends. It waits a while after each visit of the cat.
 */
export function barAt(turn: number, tiles: number, cats: number): number {
  const progress = barTurn(turn, cats, tiles) / (1.2 * tiles);
  return Math.min(0.5, Math.max(0, (0.5 * (progress - 0.15)) / 0.85));
}

/** What makes one battle play differently from another, besides who fights and where they start. */
export interface Rules {
  /** Visits of the cat. */
  cats: number;
  /** A square that was taken from a rival is safe for a while, so two fighters cannot swap one forever. */
  safe: boolean;
  /** The last two take turns painting faster, so that land keeps changing hands. */
  surges: boolean;
}

/** How long a taken square is safe, in turns per tile. */
const SAFE = 0.06;
/** How long a surge lasts, in turns per tile, and how many tiles the fighter paints on each of its turns. */
const SURGE = 0.05;
const SURGE_TILES = 4;
/** How likely the next surge goes to the one who is behind. */
const COMEBACK = 0.7;
/** With only two fighters the surges wait until there is land to win back. */
const FIRST_SURGE = 0.3;

/** How far ahead, as a share of the board, a fighter must be to take the lead. */
const CLEAR_LEAD = 0.01;

/** The fighter in the lead: whoever has it keeps it until someone is clearly ahead. */
export function leaderOf(land: number[], current: number, tiles: number): number {
  const top = land.indexOf(Math.max(...land));
  const rest = Math.max(...land.filter((_, i) => i !== top));
  return land[top] - rest > CLEAR_LEAD * tiles ? top : current;
}

/**
 * Plays a whole battle. Every turn each fighter paints exactly one tile next to its own land, free or
 * taken from a rival. Whoever does not hold more than the bar is out, and its land is free again.
 * With a `wanted` winner (not -1) it gives up as soon as that fighter is out.
 */
export function fight(board: Board, ids: AlgorithmId[], starts: number[], rng: Rng, wanted: number, { cats, safe, surges }: Rules): Battle | null {
  const { width, next, tiles } = board;
  const owner = new Int8Array(next.length).fill(FREE);
  const center = (next.length - 1) / 2;
  // Distances are looked up for every open tile on every turn, so each target gets a table once.
  const tables = new Map<number, number[]>();
  const distancesTo = (target: number) => {
    let table = tables.get(target);
    if (!table) tables.set(target, (table = next.map((_, t) => distance(width, t, target))));
    return table;
  };
  const moves: Move[] = [];
  /** Until which turn each taken tile is safe. */
  const safeUntil = new Int32Array(next.length);
  let surge = { fighter: -1, until: 0 };
  const knockouts: number[] = [];
  const visits: Visit[] = [];
  const visitsAt = visitTurns(cats, tiles.length);
  let turn = 0;

  const fighters: Fighter[] = ids.map((id, i) => ({
    id, alive: true, land: 0, open: [], listed: new Uint8Array(next.length), start: starts[i], facing: rng.int(0, 3),
  }));

  const list = (f: Fighter, tile: number) => {
    if (f.listed[tile]) return;
    f.listed[tile] = 1;
    f.open.push(tile);
  };

  const paint = (i: number, tile: number) => {
    const f = fighters[i];
    const before = owner[tile];
    owner[tile] = i;
    if (before !== FREE) {
      if (safe) safeUntil[tile] = turn + SAFE * tiles.length;
      const loser = fighters[before];
      loser.land--;
      for (const n of next[tile]) if (n >= 0 && owner[n] === before) list(loser, n);
    }
    f.land++;
    list(f, tile);
    moves.push({ turn, fighter: i, tile });
  };

  /** Whether a tile has nothing left to paint next to it, now or later. */
  const isDone = (i: number, tile: number) => owner[tile] !== i || next[tile].every((n) => n < 0 || owner[n] === i);
  const targets = (i: number, tile: number) => next[tile].filter((n) => n >= 0 && owner[n] !== i && (owner[n] === FREE || safeUntil[n] <= turn));

  /** Takes the open tile nearest to `target` (or farthest: sign -1), dropping finished ones on the way, and its best neighbour. */
  const nearest = (i: number, target: number, sign = 1): number => {
    const f = fighters[i];
    const away = distancesTo(target);
    let from = -1;
    let least = Infinity;
    f.open = f.open.filter((t) => {
      if (isDone(i, t)) {
        f.listed[t] = 0;
        return false;
      }
      const v = sign * away[t];
      if (v < least && targets(i, t).length) [least, from] = [v, t];
      return true;
    });
    if (from < 0) return -1;
    return targets(i, from).reduce((a, b) => (sign * away[b] < sign * away[a] ? b : a));
  };

  /** The tile a fighter paints next, or -1 if everything around it is safe. */
  const choose = (i: number): number => {
    const f = fighters[i];
    if (f.id === "rim") return nearest(i, center, -1);
    if (f.id === "hunter") {
      const rivals = fighters.filter((r) => r.alive && r !== f);
      const target = rivals.length ? rivals.reduce((a, b) => (b.land > a.land ? b : a)).start : center;
      return nearest(i, target);
    }
    // Tiles with only safe neighbours are passed over, and kept for later.
    let passed = 0;
    while (passed < f.open.length) {
      // BFS takes its oldest tile, Random any, DFS and the spiral their newest.
      const k: number = f.id === "bfs" ? passed : f.id === "random" ? rng.int(0, f.open.length - 1) : f.open.length - 1 - passed;
      const from = f.open[k];
      if (isDone(i, from)) {
        f.listed[from] = 0;
        f.open.splice(k, 1);
        continue;
      }
      const options = targets(i, from);
      if (!options.length) {
        passed++;
        continue;
      }
      if (f.id !== "spiral") return rng.pick(options);
      // Turn right if it can, else go straight on, left, or back.
      const by = [1, 0, 3, 2].find((d) => options.includes(next[from][(f.facing + d) % 4]))!;
      f.facing = (f.facing + by) % 4;
      return next[from][f.facing];
    }
    return -1;
  };

  starts.forEach((tile, i) => paint(i, tile));
  let leader = -1;
  let leadChanges = 0;
  let landAtFirstOut: number[] = [];
  const order = ids.map((_, i) => i);
  for (;;) {
    turn++;
    // A new order every turn, so nobody gains from moving first.
    for (let k = order.length - 1; k > 0; k--) {
      const j = rng.int(0, k);
      [order[k], order[j]] = [order[j], order[k]];
    }
    const duel = surges && turn > FIRST_SURGE * tiles.length ? order.filter((i) => fighters[i].alive) : [];
    if (duel.length === 2 && turn >= surge.until) {
      const [behind, ahead] = duel.sort((a, b) => fighters[a].land - fighters[b].land);
      surge = { fighter: rng.next() < COMEBACK ? behind : ahead, until: turn + Math.round(SURGE * tiles.length * rng.range(0.7, 1.3)) };
    }
    for (const i of order) {
      for (let n = duel.length === 2 && i === surge.fighter ? SURGE_TILES : 1; n > 0; n--) {
        if (!fighters[i].alive || !fighters[i].land || fighters[i].land === tiles.length) break;
        const tile = choose(i);
        if (tile < 0) break;
        paint(i, tile);
      }
    }

    const alive = fighters.filter((f) => f.alive);
    if (alive.length === 1) {
      if (alive[0].land < tiles.length) continue;
      const winner = fighters.indexOf(alive[0]);
      return { starts, moves, visits, winner, knockouts, turns: turn, leadChanges, deficit: Math.max(...landAtFirstOut) - landAtFirstOut[winner] };
    }
    // In this turn's shuffled order, so chance decides between equals.
    const least = order.map((i) => fighters[i]).filter((f) => f.alive).reduce((a, b) => (b.land < a.land ? b : a));
    // Two fighters can each hold exactly half and keep trading tiles, so being level with the bar is not enough.
    if (least.land <= barAt(turn, tiles.length, cats) * tiles.length) {
      if (!knockouts.length) landAtFirstOut = fighters.map((f) => f.land);
      const i = fighters.indexOf(least);
      if (i === wanted) return null;
      least.alive = false;
      least.land = 0;
      for (const t of tiles) if (owner[t] === i) owner[t] = FREE;
      moves.push({ turn, fighter: i, tile: OUT });
      knockouts.push(turn);
    }
    const now = leaderOf(fighters.map((f) => f.land), leader, tiles.length);
    if (now !== leader && leader >= 0 && fighters[leader].alive) leadChanges++;
    leader = now;

    if (visitsAt.includes(turn) && fighters.filter((f) => f.alive).length > 1) {
      const land = fighters.map((f) => f.land);
      const target = land.indexOf(Math.max(...land));
      const visit = aim(board, owner, land, target, barAt(turn, tiles.length, cats) * tiles.length, turn, rng.fork("cat"));
      moves.push({ turn, fighter: target, tile: CAT });
      visits.push(visit);
      for (const { tile } of swatted(board, visit)) {
        if (owner[tile] === FREE) continue;
        fighters[owner[tile]].land--;
        owner[tile] = FREE;
      }
      // The gap is open to everyone around it.
      for (const t of tiles) if (owner[t] !== FREE && next[t].some((n) => n >= 0 && owner[n] === FREE)) list(fighters[owner[t]], t);
    }
  }
}

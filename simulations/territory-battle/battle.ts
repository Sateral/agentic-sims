import type { Rng } from "@reels/core";
import { distance, FREE, type Board } from "./board";
import { Border } from "./border";
import { DRAWERS, makePlanner, PENS, type DrawerId, type Planner, type Stroke } from "./strokes";
import { weaponOf, type WeaponId } from "./weapons";
import { barTurn, oldCats, planStrikes, type Schedule } from "./weapons/schedule";

export const ALGORITHMS = [...DRAWERS, "bfs", "random", "dfs", "hunter", "spiral", "rim"] as const;
export type AlgorithmId = (typeof ALGORITHMS)[number];

export const ALGORITHM_NAMES: Record<AlgorithmId, string> = {
  bfs: "BFS",
  dfs: "DFS",
  random: "Random",
  hunter: "Hunter",
  spiral: "Spiral",
  rim: "Rim",
  lightning: "Lightning",
  bubbles: "Bubbles",
  rays: "Rays",
  snake: "Snake",
  swirl: "Swirl",
  rocket: "Rocket",
};

/** Instead of a tile: the fighter went out, or a weapon struck it. */
export const OUT = -1;
export const STRUCK = -2;

const isDrawer = (id: AlgorithmId): id is DrawerId => (DRAWERS as readonly string[]).includes(id);

/** Something that happened in a battle: a fighter painted a tile, or one of the above. */
export interface Move {
  turn: number;
  fighter: number;
  tile: number;
}

/** A weapon that struck, and for whom it was meant. */
export interface Strike {
  turn: number;
  weapon: WeaponId;
  target: number;
  /** Tiles the target lost to it. */
  lost: number;
  /** Where exactly it struck. Only the weapon itself can read this. */
  plan: unknown;
}

export interface Battle {
  starts: number[];
  moves: Move[];
  /** When weapons were due, and those that struck before the battle was over. */
  schedule: Schedule;
  strikes: Strike[];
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
  /** Used instead of that list by those who go for the nearest tile to some place, or for the oldest one. */
  border?: Border;
  /** Direction of the last move, for the spiral. */
  facing: number;
  /** For those who draw: what each pen still has to go over, and whose turn it is. */
  pens: (Stroke & { at: number })[];
  pen: number;
  plan?: Planner;
}

/**
 * Share of the board a fighter needs to stay in. It starts rising after a while and reaches a half,
 * which two fighters cannot both hold more than, so every battle ends. It waits a while after each strike of a weapon.
 */
export function barAt(turn: number, tiles: number, schedule: Schedule): number {
  const progress = barTurn(turn, schedule, tiles) / (1.2 * tiles);
  return Math.min(0.5, Math.max(0, (0.5 * (progress - 0.15)) / 0.85));
}

/** What makes one battle play differently from another, besides who fights and where they start. */
export interface Rules {
  /** Weapons that strike, in this order. */
  weapons: WeaponId[];
  /** Visits of the cat at fixed times, as in videos from before there were weapons. */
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
/** How long a tile holds out with one rival on three sides, in turns per tile. Ten times as long in the beginning. */
const HOLDS_OUT = 0.025;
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
 * Plays a whole battle. Every turn each fighter paints exactly one tile, free or taken from a rival: next to
 * its own land, or along the stroke it is drawing. Whoever does not hold more than the bar is out, and its land is free again.
 * With a `wanted` winner (not -1) it gives up as soon as that fighter is out.
 */
export function fight(board: Board, ids: AlgorithmId[], starts: number[], rng: Rng, wanted: number, { weapons, cats, safe, surges }: Rules): Battle | null {
  const { width, next, tiles } = board;
  const owner = new Int8Array(next.length).fill(FREE);
  const center = (next.length - 1) / 2;
  // Distances are looked up for every open tile on every turn, so each target gets a table once.
  const tables = new Map<number, Float64Array>();
  const distancesTo = (target: number) => {
    let table = tables.get(target);
    if (!table) tables.set(target, (table = Float64Array.from(next, (_, t) => distance(width, t, target))));
    return table;
  };
  /** Lowest at the edge of the circle. */
  const fromEdge = distancesTo(center).map((d) => -d);
  /** All tiles alike, so the oldest comes first. */
  const anywhere = new Float64Array(next.length);
  const moves: Move[] = [];
  /** For each painted tile, how many tiles next to it its owner could still paint, now or later. */
  const edges = new Int8Array(next.length);
  // Only strokes leave tiles all over the place that others then swallow.
  const strokes = ids.some(isDrawer);
  /** Tiles that may fall to a rival around them, by the turn on which that happens. */
  const falling = new Map<number, number[]>();
  const besieged = new Uint8Array(next.length);
  /** Who has at least three sides of a tile that is not theirs, or FREE. */
  const besieger = (tile: number) => {
    const sides = next[tile];
    // Of three sides alike, one is among the first two.
    for (let k = 0; k < 2; k++) {
      const by = sides[k] < 0 ? FREE : owner[sides[k]];
      if (by === FREE || by === owner[tile]) continue;
      let count = 0;
      for (const n of sides) if (n >= 0 && owner[n] === by) count++;
      if (count > 2) return by;
    }
    return FREE;
  };
  const besiege = (tile: number, until: number) => {
    besieged[tile] = 1;
    const then = falling.get(until);
    if (then) then.push(tile);
    else falling.set(until, [tile]);
  };
  /** Call after a tile changed hands. */
  const recount = (tile: number) => {
    for (let k = -1; k < 4; k++) {
      const t = k < 0 ? tile : next[tile][k];
      if (t < 0) continue;
      if (strokes && !besieged[t] && besieger(t) !== FREE) {
        const holds = (HOLDS_OUT * tiles.length) / Math.min(1, Math.max(0.1, turn / tiles.length));
        besiege(t, turn + Math.ceil(holds * rng.range(0.5, 1.5)));
      }
      if (owner[t] === FREE) continue;
      let count = 0;
      for (const n of next[t]) if (n >= 0 && owner[n] !== owner[t]) count++;
      edges[t] = count;
      const { border } = fighters[owner[t]];
      if (edges[t] === 0) border?.doubt(t);
      else border?.wake(t);
    }
  };
  /** Until which turn each taken tile is safe. */
  const safeUntil = new Int32Array(next.length);
  /** Until which turn the ground burns where a weapon struck. */
  const burnsUntil = new Int32Array(next.length);
  let surge = { fighter: -1, until: 0 };
  const knockouts: number[] = [];
  const strikes: Strike[] = [];
  const schedule = weapons.length ? planStrikes(weapons, tiles.length, rng.fork("schedule")) : oldCats(cats, tiles.length);
  let turn = 0;

  const fighters: Fighter[] = ids.map((id, i) => ({
    id, alive: true, land: 0, open: [], listed: new Uint8Array(next.length), start: starts[i], facing: rng.int(0, 3),
    border: ["bfs", "hunter", "rim"].includes(id) ? new Border(next.length, id !== "bfs", (tile) => isDone(i, tile), (tile) => readyAt(i, tile)) : undefined,
    pens: isDrawer(id) ? Array.from({ length: PENS[id] }, () => ({ path: [], at: 0, reach: 0, flight: 0 })) : [], pen: 0,
    plan: isDrawer(id) ? makePlanner(id, board, starts[i], rng.fork(`strokes${i}`)) : undefined,
  }));

  const list = (f: Fighter, tile: number) => {
    if (f.border) return f.border.add(tile);
    if (f.listed[tile]) return;
    f.listed[tile] = 1;
    f.open.push(tile);
  };

  const paint = (i: number, tile: number) => {
    const f = fighters[i];
    const before = owner[tile];
    owner[tile] = i;
    recount(tile);
    if (before !== FREE) {
      if (safe) safeUntil[tile] = turn + SAFE * tiles.length;
      const loser = fighters[before];
      loser.land--;
      loser.border?.doubt(tile);
      for (const n of next[tile]) if (n >= 0 && owner[n] === before) list(loser, n);
    }
    f.land++;
    list(f, tile);
    moves.push({ turn, fighter: i, tile });
  };

  /** Whether a tile has nothing left to paint next to it, now or later. */
  const isDone = (i: number, tile: number) => owner[tile] !== i || edges[tile] === 0;
  const isTarget = (i: number, n: number) => n >= 0 && owner[n] !== i && (owner[n] === FREE ? burnsUntil[n] : safeUntil[n]) <= turn;
  const targets = (i: number, tile: number) => next[tile].filter((n) => isTarget(i, n));
  const hasTarget = (i: number, [a, b, c, d]: number[]) => isTarget(i, a) || isTarget(i, b) || isTarget(i, c) || isTarget(i, d);

  /** The first turn on which one of the tiles next to this one can be painted. */
  const readyAt = (i: number, tile: number) => {
    let first = Infinity;
    for (const n of next[tile]) if (n >= 0 && owner[n] !== i) first = Math.min(first, owner[n] === FREE ? burnsUntil[n] : safeUntil[n]);
    return first;
  };

  /** Goes on from the open tile with the lowest distance, to its best neighbour. */
  const nearest = (i: number, border: Border, distances: Float64Array): number => {
    const from = border.nearest(distances, turn);
    return from < 0 ? -1 : targets(i, from).reduce((a, b) => (distances[b] < distances[a] ? b : a));
  };

  /** A random tile next to its land that a fighter can paint now, or -1 if it finds none quickly. */
  const anyTarget = (i: number): number => {
    const { open, listed } = fighters[i];
    for (let tries = 0; tries < 30 && open.length; tries++) {
      const k = rng.int(0, open.length - 1);
      const from = open[k];
      if (isDone(i, from)) {
        listed[from] = 0;
        open[k] = open[open.length - 1];
        open.pop();
      } else if (hasTarget(i, next[from])) return rng.pick(targets(i, from));
    }
    return -1;
  };

  /** A random tile of the rival with the most land, or -1. */
  const rivalTile = (i: number): number => {
    let rival = -1;
    fighters.forEach((r, k) => {
      if (k !== i && r.alive && r.land > (fighters[rival]?.land ?? 0)) rival = k;
    });
    for (let tries = 0; rival >= 0 && tries < 200; tries++) {
      const tile = rng.pick(tiles);
      if (owner[tile] === rival) return tile;
    }
    return rival < 0 ? -1 : fighters[rival].start;
  };

  /** The next tile of the strokes a fighter is drawing, or -1 if they lead nowhere right now. */
  const draw = (i: number, plan: Planner): number => {
    const f = fighters[i];
    for (let tries = 0; tries < 2 * f.pens.length; tries++) {
      const pen = f.pens[f.pen];
      f.pen = (f.pen + 1) % f.pens.length;
      for (let planned = false; ; planned = true) {
        while (pen.at < pen.path.length) {
          const tile = pen.path[pen.at++];
          if (!isTarget(i, tile) || (owner[tile] !== FREE && pen.at <= pen.flight)) continue;
          // Strokes get stuck in land that is taken. Otherwise they cut all of it to shreds, and nobody can follow it.
          if (owner[tile] !== FREE && pen.reach-- <= 0) break;
          return tile;
        }
        if (planned) break;
        const to = anyTarget(i);
        if (to < 0) return -1;
        Object.assign(pen, plan({ to, rival: rivalTile(i) }), { at: 0 });
      }
    }
    return anyTarget(i);
  };

  /** The tile a fighter paints next, or -1 if everything around it is safe. */
  const choose = (i: number): number => {
    const f = fighters[i];
    if (f.plan) {
      const tile = draw(i, f.plan);
      if (tile >= 0) return tile;
    }
    if (f.border) {
      if (f.id === "bfs") {
        const from = f.border.nearest(anywhere, turn);
        return from < 0 ? -1 : rng.pick(targets(i, from));
      }
      if (f.id === "rim") return nearest(i, f.border, fromEdge);
      const rivals = fighters.filter((r) => r.alive && r !== f);
      const target = rivals.length ? rivals.reduce((a, b) => (b.land > a.land ? b : a)).start : center;
      return nearest(i, f.border, distancesTo(target));
    }
    // Tiles with only safe neighbours are passed over, and kept for later.
    let passed = 0;
    while (passed < f.open.length) {
      // Random takes any tile, DFS and the spiral their newest.
      const k: number = f.id === "random" ? rng.int(0, f.open.length - 1) : f.open.length - 1 - passed;
      const from = f.open[k];
      if (isDone(i, from)) {
        f.listed[from] = 0;
        f.open.splice(k, 1);
        continue;
      }
      if (!hasTarget(i, next[from])) {
        passed++;
        continue;
      }
      const options = targets(i, from);
      if (f.id !== "spiral") return rng.pick(options);
      // Turn right if it can, else go straight on, left, or back.
      const by = [1, 0, 3, 2].find((d) => options.includes(next[from][(f.facing + d) % 4]))!;
      f.facing = (f.facing + by) % 4;
      return next[from][f.facing];
    }
    return -1;
  };

  /**
   * A tile with one rival on three sides falls to that rival before long. So thin strokes through someone's land
   * wither, and what looks like noise turns back into land that anyone can follow.
   */
  const swallow = () => {
    const due = falling.get(turn);
    if (!due) return;
    falling.delete(turn);
    for (const tile of due) {
      besieged[tile] = 0;
      const by = besieger(tile);
      if (by === FREE) continue;
      const holds = Math.max(safeUntil[tile], burnsUntil[tile]);
      if (holds > turn) besiege(tile, holds);
      else paint(by, tile);
    }
  };

  /** A weapon strikes: tiles go, whoever they belong to, and the ground may burn for a while. */
  const strike = (id: WeaponId) => {
    const weapon = weaponOf(id);
    const luck = rng.fork(id);
    const land = fighters.map((f) => f.land);
    const alive = ids.map((_, i) => i).filter((i) => fighters[i].alive);
    const target = weapon.picks === "leader" ? land.indexOf(Math.max(...land)) : luck.pick(alive);
    const plan = weapon.aim({ board, owner, land, target, needed: barAt(turn, tiles.length, schedule) * tiles.length }, luck);
    const hits = weapon.hits(board, plan);
    for (const { tile, burn = 0 } of hits) if (burn) burnsUntil[tile] = turn + Math.round(burn * tiles.length);
    const lost = hits.map((hit) => hit.tile).filter((t) => owner[t] !== FREE);
    moves.push({ turn, fighter: target, tile: STRUCK });
    strikes.push({ turn, weapon: id, target, lost: lost.filter((t) => owner[t] === target).length, plan });
    for (const t of lost) {
      fighters[owner[t]].land--;
      fighters[owner[t]].border?.doubt(t);
      owner[t] = FREE;
    }
    lost.forEach(recount);
    // The gap is open to everyone around it.
    for (const t of tiles) if (owner[t] !== FREE && next[t].some((n) => n >= 0 && owner[n] === FREE)) list(fighters[owner[t]], t);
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
    swallow();

    const alive = fighters.filter((f) => f.alive);
    if (alive.length === 1) {
      if (alive[0].land < tiles.length) continue;
      const winner = fighters.indexOf(alive[0]);
      return { starts, moves, schedule, strikes, winner, knockouts, turns: turn, leadChanges, deficit: Math.max(...landAtFirstOut) - landAtFirstOut[winner] };
    }
    // In this turn's shuffled order, so chance decides between equals.
    const least = order.map((i) => fighters[i]).filter((f) => f.alive).reduce((a, b) => (b.land < a.land ? b : a));
    // Two fighters can each hold exactly half and keep trading tiles, so being level with the bar is not enough.
    if (least.land <= barAt(turn, tiles.length, schedule) * tiles.length) {
      if (!knockouts.length) landAtFirstOut = fighters.map((f) => f.land);
      const i = fighters.indexOf(least);
      if (i === wanted) return null;
      least.alive = false;
      least.land = 0;
      const lost = tiles.filter((t) => owner[t] === i);
      for (const t of lost) owner[t] = FREE;
      lost.forEach(recount);
      moves.push({ turn, fighter: i, tile: OUT });
      knockouts.push(turn);
    }
    const now = leaderOf(fighters.map((f) => f.land), leader, tiles.length);
    if (now !== leader && leader >= 0 && fighters[leader].alive) leadChanges++;
    leader = now;

    const due = schedule.find((s) => s.turn === turn);
    if (due && fighters.filter((f) => f.alive).length > 1) strike(due.weapon);
  }
}

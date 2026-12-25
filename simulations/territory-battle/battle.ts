import type { Rng } from "@reels/core";
import { distance, FREE, type Board } from "./board";
import { fighterOf, type FighterId } from "./fighters";
import type { Mind } from "./fighters/fighter";
import { makeRampages, RAMPAGE_TILES, type Rampage } from "./rampage";
import { weaponOf, type WeaponId } from "./weapons";
import { barTurn, oldCats, planStrikes, type Schedule } from "./weapons/schedule";

/** Instead of a tile: the fighter went out, or a weapon struck it. */
export const OUT = -1;
export const STRUCK = -2;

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
  rampages: Rampage[];
  winner: number;
  /** Turn of each knockout. */
  knockouts: number[];
  /** Turn on which the winner owns every tile. */
  turns: number;
  leadChanges: number;
  /** Tiles the winner was behind the leader when the first fighter went out. */
  deficit: number;
}

/** A fighter's part in this battle. */
interface Side {
  alive: boolean;
  land: number;
  start: number;
  mind: Mind;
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
  /** Before that, a fighter now and then goes on a rampage. */
  rampages: boolean;
  /** Fighters that draw lines draw thick ones, and leave fewer scraps behind. */
  thick: boolean;
}

/** How long a taken square is safe, in turns per tile. */
const SAFE = 0.06;
/** How long a surge lasts, in turns per tile, and how many tiles the fighter paints on each of its turns. */
const SURGE = 0.05;
const SURGE_TILES = 4;
/** How likely the next surge goes to the one who is behind. */
const COMEBACK = 0.7;
/** How long a tile holds out with one rival on three sides, in turns per tile. Ten times as long in the beginning. */
const HOLDS_OUT = { thin: 0.025, thick: 0.01 };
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
export function fight(board: Board, ids: FighterId[], starts: number[], rng: Rng, wanted: number, { weapons, cats, safe, surges, rampages, thick }: Rules): Battle | null {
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
  const moves: Move[] = [];
  /** For each painted tile, how many tiles next to it its owner could still paint, now or later. */
  const edges = new Int8Array(next.length);
  const scattered = ids.some((id) => fighterOf(id).scatters);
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
      if (scattered && !besieged[t] && besieger(t) !== FREE) {
        const holds = ((thick ? HOLDS_OUT.thick : HOLDS_OUT.thin) * tiles.length) / Math.min(1, Math.max(0.1, turn / tiles.length));
        besiege(t, turn + Math.ceil(holds * rng.range(0.5, 1.5)));
      }
      if (owner[t] === FREE) continue;
      let count = 0;
      for (const n of next[t]) if (n >= 0 && owner[n] !== owner[t]) count++;
      edges[t] = count;
      const { mind } = fighters[owner[t]];
      if (edges[t] === 0) mind.doubt?.(t);
      else mind.wake?.(t);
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
  const rampaged: Rampage[] = [];
  const rampager = rampages ? makeRampages(tiles.length, rampaged, rng.fork("rampages")) : null;
  let turn = 0;

  const paint = (i: number, tile: number) => {
    const f = fighters[i];
    const before = owner[tile];
    owner[tile] = i;
    recount(tile);
    if (before !== FREE) {
      if (safe) safeUntil[tile] = turn + SAFE * tiles.length;
      const loser = fighters[before];
      loser.land--;
      loser.mind.doubt?.(tile);
      for (const n of next[tile]) if (n >= 0 && owner[n] === before) loser.mind.add(n);
    }
    f.land++;
    f.mind.add(tile);
    moves.push({ turn, fighter: i, tile });
  };

  const isTarget = (i: number, n: number) => n >= 0 && owner[n] !== i && (owner[n] === FREE ? burnsUntil[n] : safeUntil[n]) <= turn;
  const hasTarget = (i: number, [a, b, c, d]: number[]) => isTarget(i, a) || isTarget(i, b) || isTarget(i, c) || isTarget(i, d);

  /** The first turn on which one of the tiles next to this one can be painted. */
  const readyAt = (i: number, tile: number) => {
    let first = Infinity;
    for (const n of next[tile]) if (n >= 0 && owner[n] !== i) first = Math.min(first, owner[n] === FREE ? burnsUntil[n] : safeUntil[n]);
    return first;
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

  const fighters: Side[] = ids.map((id, i) => {
    // Everyone draws a direction, also those who do not need one: it keeps the luck of battles from before.
    const facing = rng.int(0, 3);
    const mind = fighterOf(id).enter({
      board, start: starts[i], rng, thick, facing,
      ownLuck: () => rng.fork(`strokes${i}`),
      turn: () => turn,
      isFree: (tile) => owner[tile] === FREE,
      isTarget: (tile) => isTarget(i, tile),
      targets: (tile) => next[tile].filter((n) => isTarget(i, n)),
      hasTarget: (tile) => hasTarget(i, next[tile]),
      isDone: (tile) => owner[tile] !== i || edges[tile] === 0,
      readyAt: (tile) => readyAt(i, tile),
      distancesTo,
      strongestStart: () => {
        const rivals = fighters.filter((r, k) => r.alive && k !== i);
        return rivals.length ? rivals.reduce((a, b) => (b.land > a.land ? b : a)).start : center;
      },
      strongestTile: () => rivalTile(i),
    });
    return { alive: true, land: 0, start: starts[i], mind };
  });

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
      fighters[owner[t]].mind.doubt?.(t);
      owner[t] = FREE;
    }
    lost.forEach(recount);
    // The gap is open to everyone around it.
    for (const t of tiles) if (owner[t] !== FREE && next[t].some((n) => n >= 0 && owner[n] === FREE)) fighters[owner[t]].mind.add(t);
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
    const left = order.filter((i) => fighters[i].alive);
    const wild = rampager && left.length > 2 ? rampager(turn, left) : -1;
    const duel = surges && turn > FIRST_SURGE * tiles.length ? left : [];
    if (duel.length === 2 && turn >= surge.until) {
      const [behind, ahead] = duel.sort((a, b) => fighters[a].land - fighters[b].land);
      surge = { fighter: rng.next() < COMEBACK ? behind : ahead, until: turn + Math.round(SURGE * tiles.length * rng.range(0.7, 1.3)) };
    }
    for (const i of order) {
      const count = i === wild ? RAMPAGE_TILES : duel.length === 2 && i === surge.fighter ? SURGE_TILES : 1;
      for (let n = count; n > 0; n--) {
        if (!fighters[i].alive || !fighters[i].land || fighters[i].land === tiles.length) break;
        const tile = fighters[i].mind.choose();
        if (tile < 0) break;
        paint(i, tile);
      }
    }
    swallow();

    const alive = fighters.filter((f) => f.alive);
    if (alive.length === 1) {
      if (alive[0].land < tiles.length) continue;
      const winner = fighters.indexOf(alive[0]);
      return { starts, moves, schedule, strikes, rampages: rampaged, winner, knockouts, turns: turn, leadChanges, deficit: Math.max(...landAtFirstOut) - landAtFirstOut[winner] };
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

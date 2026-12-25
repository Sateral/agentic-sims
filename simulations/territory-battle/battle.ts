import type { Rng } from "@reels/core";
import { distance, FREE, type Board } from "./board";
import { fighterOf, type FighterId } from "./fighters";
import type { Mind } from "./fighters/fighter";
import { Ground } from "./ground";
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

/** Puts a list in a new order, in place. */
export function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let k = list.length - 1; k > 0; k--) {
    const j = rng.int(0, k);
    [list[k], list[j]] = [list[j], list[k]];
  }
  return list;
}

/**
 * Plays a whole battle. Every turn each fighter paints exactly one tile, free or taken from a rival: next to
 * its own land, or along the stroke it is drawing. Whoever does not hold more than the bar is out, and its land is free again.
 * With a `wanted` winner (not -1) it gives up as soon as that fighter is out.
 */
export function fight(board: Board, ids: FighterId[], starts: number[], rng: Rng, wanted: number, { weapons, cats, safe, surges, rampages, thick }: Rules): Battle | null {
  const { width, next, tiles } = board;
  const moves: Move[] = [];
  const knockouts: number[] = [];
  const strikes: Strike[] = [];
  const schedule = weapons.length ? planStrikes(weapons, tiles.length, rng.fork("schedule")) : oldCats(cats, tiles.length);
  const ground = new Ground(board, rng, { safe, thick, falls: ids.some((id) => fighterOf(id).scatters) }, (owner, tile, done) => {
    const { mind } = fighters[owner];
    if (done) mind.doubt?.(tile);
    else mind.wake?.(tile);
  });

  // Distances are looked up for every open tile on every turn, so each target gets a table once.
  const tables = new Map<number, Float64Array>();
  const distancesTo = (target: number) => {
    let table = tables.get(target);
    if (!table) tables.set(target, (table = Float64Array.from(next, (_, t) => distance(width, t, target))));
    return table;
  };
  const rampaged: Rampage[] = [];
  const rampager = rampages ? makeRampages(tiles.length, rampaged, rng.fork("rampages")) : null;

  /** The living rival of a fighter with the most land, the first of them if several do. */
  const strongestRival = (i: number) => {
    const rivals = fighters.filter((r, k) => r.alive && k !== i);
    return rivals.length ? rivals.reduce((a, b) => (b.land > a.land ? b : a)) : null;
  };
  /** A random tile of that rival, or -1. */
  const strongestTile = (i: number): number => {
    const rival = strongestRival(i);
    if (!rival?.land) return -1;
    const k = fighters.indexOf(rival);
    for (let tries = 0; tries < 200; tries++) {
      const tile = rng.pick(tiles);
      if (ground.owner[tile] === k) return tile;
    }
    return rival.start;
  };

  const fighters: Side[] = ids.map((id, i) => {
    // Everyone draws a direction, also those who do not need one: it keeps the luck of battles from before.
    const facing = rng.int(0, 3);
    const mind = fighterOf(id).enter({
      board, start: starts[i], rng, thick, facing, distancesTo,
      ownLuck: () => rng.fork(`strokes${i}`),
      turn: () => ground.turn,
      isFree: (tile) => ground.owner[tile] === FREE,
      isTarget: (tile) => ground.isTarget(i, tile),
      targets: (tile) => next[tile].filter((n) => ground.isTarget(i, n)),
      hasTarget: (tile) => ground.hasTarget(i, next[tile]),
      isDone: (tile) => ground.isDone(i, tile),
      readyAt: (tile) => ground.readyAt(i, tile),
      strongestStart: () => strongestRival(i)?.start ?? (next.length - 1) / 2,
      strongestTile: () => strongestTile(i),
    });
    return { alive: true, land: 0, start: starts[i], mind };
  });
  const lands = () => fighters.map((f) => f.land);

  const paint = (i: number, tile: number) => {
    const before = ground.give(tile, i);
    if (before !== FREE) {
      const loser = fighters[before];
      loser.land--;
      loser.mind.doubt?.(tile);
      for (const n of next[tile]) if (n >= 0 && ground.owner[n] === before) loser.mind.add(n);
    }
    fighters[i].land++;
    fighters[i].mind.add(tile);
    moves.push({ turn: ground.turn, fighter: i, tile });
  };

  const knockOut = (i: number) => {
    ground.clear(tiles.filter((t) => ground.owner[t] === i));
    fighters[i].alive = false;
    fighters[i].land = 0;
    moves.push({ turn: ground.turn, fighter: i, tile: OUT });
    knockouts.push(ground.turn);
  };

  /** A weapon strikes: tiles go, whoever they belong to, and the ground may burn for a while. */
  const strike = (id: WeaponId) => {
    const { owner, turn } = ground;
    const weapon = weaponOf(id);
    const luck = rng.fork(id);
    const land = lands();
    const alive = ids.map((_, i) => i).filter((i) => fighters[i].alive);
    const target = weapon.picks === "leader" ? land.indexOf(Math.max(...land)) : luck.pick(alive);
    const plan = weapon.aim({ board, owner, land, target, needed: barAt(turn, tiles.length, schedule) * tiles.length }, luck);
    const hits = weapon.hits(board, plan);
    for (const { tile, burn = 0 } of hits) if (burn) ground.burn(tile, Math.round(burn * tiles.length));
    const lost = hits.map((hit) => hit.tile).filter((t) => owner[t] !== FREE);
    moves.push({ turn, fighter: target, tile: STRUCK });
    strikes.push({ turn, weapon: id, target, lost: lost.filter((t) => owner[t] === target).length, plan });
    for (const t of lost) {
      fighters[owner[t]].land--;
      fighters[owner[t]].mind.doubt?.(t);
    }
    ground.clear(lost);
    // The gap is open to everyone around it.
    for (const t of tiles) if (owner[t] !== FREE && next[t].some((n) => n >= 0 && owner[n] === FREE)) fighters[owner[t]].mind.add(t);
  };

  starts.forEach((tile, i) => paint(i, tile));
  let surge = { fighter: -1, until: 0 };
  let leader = -1;
  let leadChanges = 0;
  let landAtFirstOut: number[] = [];
  const order = ids.map((_, i) => i);
  for (;;) {
    const turn = ++ground.turn;
    shuffle(order, rng); // so nobody gains from moving first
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
    for (const { tile, to } of ground.fallen()) paint(to, tile);

    const alive = order.filter((i) => fighters[i].alive);
    if (alive.length === 1) {
      const [winner] = alive;
      if (fighters[winner].land < tiles.length) continue;
      return { starts, moves, schedule, strikes, rampages: rampaged, winner, knockouts, turns: turn, leadChanges, deficit: Math.max(...landAtFirstOut) - landAtFirstOut[winner] };
    }
    // In this turn's shuffled order, so chance decides between equals.
    const least = alive.reduce((a, b) => (fighters[b].land < fighters[a].land ? b : a));
    // Two fighters can each hold exactly half and keep trading tiles, so being level with the bar is not enough.
    if (fighters[least].land <= barAt(turn, tiles.length, schedule) * tiles.length) {
      if (least === wanted) return null;
      if (!knockouts.length) landAtFirstOut = lands();
      knockOut(least);
    }
    const now = leaderOf(lands(), leader, tiles.length);
    if (now !== leader && leader >= 0 && fighters[leader].alive) leadChanges++;
    leader = now;

    const due = schedule.find((s) => s.turn === turn);
    if (due && fighters.filter((f) => f.alive).length > 1) strike(due.weapon);
  }
}

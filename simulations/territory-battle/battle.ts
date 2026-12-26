import type { Rng } from "@reels/core";
import { distance, FREE, type Board } from "./board";
import { besideWall, JET_TILES, paceAfter, planBreakout, tilesOf, type Breakout } from "./breakout";
import { fighterOf, type FighterId } from "./fighters";
import type { Mind } from "./fighters/fighter";
import { Ground } from "./ground";
import { makeRampages, RAMPAGE_TILES, type Rampage } from "./rampage";
import { weaponOf, type WeaponId } from "./weapons";
import { barTurn, oldCats, planStrikes, type Schedule } from "./weapons/schedule";

/** Instead of a tile: the fighter went out, a weapon struck it, or the circle broke open, which is nobody's move. */
export const OUT = -1;
export const STRUCK = -2;
export const BROKE = -3;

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
  /** When and how the circle broke open, or null if it held. */
  breakout: Breakout | null;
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
 * When the circle has broken open, it goes on from just as much land as before, which is a smaller share of what there is now.
 */
export function barAt(turn: number, { area, tiles }: Board, schedule: Schedule, brokeOn: number): number {
  const inCircle = (turn: number) => {
    const progress = barTurn(turn, schedule, area) / (1.2 * area);
    return Math.min(0.5, Math.max(0, (0.5 * (progress - 0.15)) / 0.85));
  };
  if (brokeOn < 0) return inCircle(turn);
  const then = inCircle(brokeOn);
  const from = (then * area) / tiles.length;
  return from + ((inCircle(turn) - then) / (0.5 - then)) * (0.5 - from);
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
  /** What the circle opens up to when it breaks in the middle of the battle, or null if it holds. */
  open: Board | null;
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
export function fight(circle: Board, ids: FighterId[], starts: number[], rng: Rng, wanted: number, { weapons, cats, safe, surges, rampages, thick, open }: Rules): Battle | null {
  const { area } = circle;
  /** What is fought over right now. */
  let board = circle;
  let brokeOn = -1;
  const moves: Move[] = [];
  const knockouts: number[] = [];
  const strikes: Strike[] = [];
  const schedule = weapons.length ? planStrikes(weapons, area, rng.fork("schedule")) : oldCats(cats, area);
  const breakout = open ? planBreakout(schedule, area, rng.fork("breakout")) : null;
  /** What shoots out through the cracks once it has: whose it is, and the tiles it goes over. */
  let jets: { fighter: number; path: number[]; at: number }[] = [];
  const ground = new Ground(board, rng, { safe, thick, falls: ids.some((id) => fighterOf(id).scatters) }, (owner, tile, done) => {
    const { mind } = fighters[owner];
    if (done) mind.doubt?.(tile);
    else mind.wake?.(tile);
  });

  // Distances are looked up for every open tile on every turn, so each target gets a table once.
  const tables = new Map<number, Float64Array>();
  const distancesTo = (target: number) => {
    let table = tables.get(target);
    if (!table) tables.set(target, (table = Float64Array.from(board.next, (_, t) => distance(board, t, target))));
    return table;
  };
  const rampaged: Rampage[] = [];
  const rampager = rampages ? makeRampages(area, rampaged, rng.fork("rampages")) : null;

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
      const tile = rng.pick(board.tiles);
      if (ground.owner[tile] === k) return tile;
    }
    return rival.start;
  };

  const enter = (i: number): Mind => {
    // Everyone draws a direction, also those who do not need one: it keeps the luck of battles from before.
    const facing = rng.int(0, 3);
    return fighterOf(ids[i]).enter({
      board, start: starts[i], rng, thick, facing, distancesTo,
      ownLuck: () => rng.fork(`strokes${i}`),
      turn: () => ground.turn,
      isFree: (tile) => ground.owner[tile] === FREE,
      isTarget: (tile) => ground.isTarget(i, tile),
      targets: (tile) => board.next[tile].filter((n) => ground.isTarget(i, n)),
      hasTarget: (tile) => ground.hasTarget(i, board.next[tile]),
      isDone: (tile) => ground.isDone(i, tile),
      readyAt: (tile) => ground.readyAt(i, tile),
      strongestStart: () => strongestRival(i)?.start ?? (board.next.length - 1) / 2,
      strongestTile: () => strongestTile(i),
    });
  };
  const fighters: Side[] = ids.map((_, i) => ({ alive: true, land: 0, start: starts[i], mind: enter(i) }));
  const lands = () => fighters.map((f) => f.land);
  /** Tiles that a fighter needs to stay in. */
  const needed = (turn: number) => barAt(turn, board, schedule, brokeOn) * board.tiles.length;

  const paint = (i: number, tile: number) => {
    const before = ground.give(tile, i);
    if (before !== FREE) {
      const loser = fighters[before];
      loser.land--;
      loser.mind.doubt?.(tile);
      for (const n of board.next[tile]) if (n >= 0 && ground.owner[n] === before) loser.mind.add(n);
    }
    fighters[i].land++;
    fighters[i].mind.add(tile);
    moves.push({ turn: ground.turn, fighter: i, tile });
  };

  const knockOut = (i: number) => {
    ground.clear(board.tiles.filter((t) => ground.owner[t] === i));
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
    const plan = weapon.aim({ board, owner, land, target, needed: needed(turn) }, luck);
    const hits = weapon.hits(board, plan);
    for (const { tile, burn = 0 } of hits) if (burn) ground.burn(tile, Math.round(burn * area));
    const lost = hits.map((hit) => hit.tile).filter((t) => owner[t] !== FREE);
    moves.push({ turn, fighter: target, tile: STRUCK });
    strikes.push({ turn, weapon: id, target, lost: lost.filter((t) => owner[t] === target).length, plan });
    for (const t of lost) {
      fighters[owner[t]].land--;
      fighters[owner[t]].mind.doubt?.(t);
    }
    ground.clear(lost);
    // The gap is open to everyone around it.
    for (const t of board.tiles) if (owner[t] !== FREE && board.next[t].some((n) => n >= 0 && owner[n] === FREE)) fighters[owner[t]].mind.add(t);
  };

  /** The circle breaks open. Everyone looks at the new board as if they had just come to it, with the land they have. */
  const breakOpen = (to: Board, { cracks }: Breakout) => {
    const outside = new Set(to.tiles);
    for (const tile of circle.tiles) outside.delete(tile);
    jets = cracks.map((crack) => ({ fighter: besideWall(circle, ground.owner, crack.angle), path: tilesOf(crack, to).filter((tile) => outside.has(tile)), at: 0 }));
    board = to;
    brokeOn = ground.turn;
    ground.open(to);
    const land = shuffle(board.tiles.filter((t) => ground.owner[t] !== FREE), rng);
    fighters.forEach((fighter, i) => {
      if (fighter.alive) fighter.mind = enter(i);
    });
    for (const t of land) if (!ground.isDone(ground.owner[t], t)) fighters[ground.owner[t]].mind.add(t);
    moves.push({ turn: ground.turn, fighter: -1, tile: BROKE });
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
    const duel = surges && turn > FIRST_SURGE * area ? left : [];
    if (duel.length === 2 && turn >= surge.until) {
      const [behind, ahead] = duel.sort((a, b) => fighters[a].land - fighters[b].land);
      surge = { fighter: rng.next() < COMEBACK ? behind : ahead, until: turn + Math.round(SURGE * area * rng.range(0.7, 1.3)) };
    }
    const pace = brokeOn < 0 ? 1 : paceAfter(turn - brokeOn, area);
    for (const i of order) {
      const count = pace * (i === wild ? RAMPAGE_TILES : duel.length === 2 && i === surge.fighter ? SURGE_TILES : 1);
      for (let n = count; n > 0; n--) {
        if (!fighters[i].alive || !fighters[i].land || fighters[i].land === board.tiles.length) break;
        const tile = fighters[i].mind.choose();
        if (tile < 0) break;
        paint(i, tile);
      }
    }
    for (const jet of jets) {
      for (let n = JET_TILES; n > 0 && jet.at < jet.path.length; n--) {
        const tile = jet.path[jet.at++];
        if (jet.fighter !== FREE && fighters[jet.fighter].alive && ground.owner[tile] === FREE) paint(jet.fighter, tile);
      }
    }
    for (const { tile, to } of ground.fallen()) paint(to, tile);

    const alive = order.filter((i) => fighters[i].alive);
    if (alive.length === 1) {
      const [winner] = alive;
      if (fighters[winner].land < board.tiles.length) continue;
      return { starts, moves, schedule, strikes, rampages: rampaged, breakout: brokeOn < 0 ? null : breakout, winner, knockouts, turns: turn, leadChanges, deficit: Math.max(...landAtFirstOut) - landAtFirstOut[winner] };
    }
    // In this turn's shuffled order, so chance decides between equals.
    const least = alive.reduce((a, b) => (fighters[b].land < fighters[a].land ? b : a));
    // Two fighters can each hold exactly half and keep trading tiles, so being level with the bar is not enough.
    if (fighters[least].land <= needed(turn)) {
      if (least === wanted) return null;
      if (!knockouts.length) landAtFirstOut = lands();
      knockOut(least);
    }
    const now = leaderOf(lands(), leader, board.tiles.length);
    if (now !== leader && leader >= 0 && fighters[leader].alive) leadChanges++;
    leader = now;

    if (fighters.filter((f) => f.alive).length < 2) continue;
    const due = schedule.find((s) => s.turn === turn);
    if (due) strike(due.weapon);
    if (open && turn === breakout?.turn) breakOpen(open, breakout);
  }
}

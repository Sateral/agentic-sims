/** The clock: plays a battle back over the length of the video, holds it when something big happens, and says what is heard. */
import { track, type InitContext, type StepContext } from "@reels/core";
import { barAt, BROKE, leaderOf, STRUCK, type Move, type Strike } from "./battle";
import { distance, FREE, sideOf, type Board } from "./board";
import { BURST, CRACKS, WARNING, type Breakout } from "./breakout";
import { fighterOf, type FighterId } from "./fighters";
import type { Rampage } from "./rampage";
import { findBattle } from "./search";
import { castOf, type Params } from "./settings";
import { weaponOf } from "./weapons";
import type { Schedule } from "./weapons/schedule";
import type { Hit } from "./weapons/weapon";

/** The countdown is three beats of the soundtrack. */
export const INTRO = 3 * track.BEAT;
/** Everything stops for a moment when a fighter goes out. */
export const HOLD = 0.6;
/** Seconds the winner takes to fill the rest of the circle. It is quick when there is more to come. */
const VICTORY_LAP = { cat: 1.3, plain: 2.4, flood: 1.3 };
/** Seconds the winner has the circle to itself before the cat comes down on it, and that the shock takes to the edge. */
export const GLOAT = 0.6;
const SHOCK = 0.3;
/** Seconds the winner holds its breath before it breaks out. */
const BREATH = 0.35;
/** One in so many tiles that a weapon knocks off is heard. On a fine board it has more to knock off, so fewer. */
const clatter = (tiles: number) => Math.max(14, Math.round(tiles / 78));
export interface State {
  /** What is fought over: the circle, until it breaks open. */
  board: Board;
  /** What it opens up to, and when and how, if it does in this battle. */
  open: Board | null;
  breakout: Breakout | null;
  /** When it did, or -1, and how often the wall has cracked so far. */
  brokeAt: number;
  cracked: number;
  fighters: { id: FighterId; name: string; start: number; land: number; outAt: number }[];
  /** Who owns each tile, FREE if nobody does, and since when. */
  owner: Int8Array;
  since: Float32Array;
  /** Who owned each tile before that. */
  before: Int8Array;
  /** Land lost at each knockout, for the view to clear away. */
  fallen: { fighter: number; tiles: number[]; at: number }[];
  /** Weapons that struck so far, with when each did; tiles go one after another. `knocked` counts those that someone owned. */
  strikes: (Strike & { at: number; hits: (Hit & { owner: number })[]; gone: number; knocked: number })[];
  /** All of them, known from the start so that they can be seen coming, and how many of their moments have been played. */
  planned: (Strike & { played: number })[];
  schedule: Schedule;
  /** All rampages of the battle, and how many have begun. */
  rampages: Rampage[];
  rampaged: number;
  /** For each tile, the turn until which it burns. */
  burnsUntil: Int32Array;
  /** For each tile, how many seconds it takes to cool down since a weapon melted it, or 0. */
  cools: Float32Array;
  ending: Params["ending"];
  /** When the winner had every tile, or -1. */
  filledAt: number;
  /** The cat's last word: when it came down, and the tiles in the order the shock reaches them. */
  slam: { at: number; tiles: number[]; gone: number } | null;
  /** When the winner broke out of the circle, or -1. */
  floodAt: number;
  moves: Move[];
  /** Moves already shown. */
  shown: number;
  turn: number;
  /** Turns per second while fighting and on the victory lap. */
  rate: number;
  lapRate: number;
  /** Seconds left of the pause after a knockout or for a weapon. */
  hold: number;
  leader: number;
  /** A lead change waiting for the next sixteenth note, or -1. */
  pendingLead: number;
  countdown: number;
  /** Sixteenth notes played so far. */
  pulse: number;
  intensity: number;
  song: number;
  time: number;
}

export function init(p: Params, { rng, width, height }: InitContext): State {
  const { battle: best, board, open } = findBattle(p, { width, height }, rng);
  const decided = best.knockouts[best.knockouts.length - 1];
  const state: State = {
    board,
    open: best.breakout && open,
    breakout: best.breakout,
    brokeAt: -1,
    cracked: 0,
    fighters: castOf(p).map((id, i) => ({ id, name: fighterOf(id).name, start: best.starts[i], land: 0, outAt: -1 })),
    owner: new Int8Array(board.next.length).fill(FREE),
    since: new Float32Array(board.next.length),
    before: new Int8Array(board.next.length).fill(FREE),
    fallen: [],
    strikes: [],
    planned: best.strikes.map((strike) => ({ ...strike, played: 0 })),
    schedule: best.schedule,
    rampages: best.rampages,
    rampaged: 0,
    burnsUntil: new Int32Array(board.next.length),
    cools: new Float32Array(board.next.length),
    ending: p.ending,
    filledAt: -1,
    slam: null,
    floodAt: -1,
    moves: best.moves,
    shown: 0,
    turn: 0,
    rate: decided / p.battleSeconds,
    lapRate: Math.max(1, best.turns - decided) / VICTORY_LAP[p.ending],
    hold: 0,
    leader: -1,
    pendingLead: -1,
    countdown: 0,
    pulse: 0,
    intensity: 1,
    song: p.song,
    time: 0,
  };
  showMoves(state, () => {});
  return state;
}

/** Share of the board a fighter needs right now to stay in. */
export const bar = (s: State) => barAt(s.turn, s.board, s.schedule, s.brokeAt < 0 ? -1 : s.breakout!.turn);

export const standing = (s: State) => s.fighters.filter((f) => f.outAt < 0);

export function isFinished(s: State): boolean {
  return s.shown === s.moves.length;
}

/** Plays the moves that are due. Stops at a knockout, to hold the picture, for a weapon, and when the circle breaks. */
function showMoves(s: State, emit: StepContext["emit"]): void {
  while (!isFinished(s) && s.moves[s.shown].turn <= s.turn) {
    const { turn, fighter: i, tile } = s.moves[s.shown++];
    if (tile === BROKE) {
      s.board = s.open!;
      s.brokeAt = s.time;
      s.turn = turn;
      s.hold = BURST;
      emit("breakout", { pulse: s.pulse, song: s.song });
      return;
    }
    const f = s.fighters[i];
    if (tile >= 0) {
      if (s.owner[tile] !== FREE) s.fighters[s.owner[tile]].land--;
      s.before[tile] = s.owner[tile];
      s.owner[tile] = i;
      s.since[tile] = s.time;
      f.land++;
      continue;
    }
    if (tile === STRUCK) {
      const { played, ...strike } = s.planned[s.strikes.length];
      const weapon = weaponOf(strike.weapon);
      const hits = weapon.hits(s.board, strike.plan).map((hit) => ({ ...hit, owner: s.owner[hit.tile] }));
      s.strikes.push({ ...strike, at: s.time, hits, gone: 0, knocked: 0 });
      s.turn = turn;
      s.hold = weapon.seconds;
      return;
    }
    const tiles = s.board.tiles.filter((t) => s.owner[t] === i);
    tiles.sort((a, b) => distance(s.board, a, f.start) - distance(s.board, b, f.start));
    for (const t of tiles) s.owner[t] = FREE;
    s.fallen.push({ fighter: i, tiles, at: s.time });
    f.land = 0;
    f.outAt = s.time;
    s.turn = turn;
    s.hold = HOLD;
    emit("out", { left: standing(s).length, pulse: s.pulse, song: s.song });
    return;
  }
}

/** Who is on a rampage right now, or -1. */
export const rampager = (s: State) => s.rampages.find((r) => r.from <= s.turn && s.turn < r.until && s.fighters[r.fighter].outAt < 0)?.fighter ?? -1;

/** The weapon that strikes next, and the seconds until then. */
export function upcoming(s: State): { strike: Strike; seconds: number } | null {
  const strike = s.planned[s.strikes.length];
  return strike ? { strike, seconds: (strike.turn - s.turn) / s.rate } : null;
}

/** Seconds since the circle broke open, or negative before that, once it can be seen coming. Null if there is nothing to see. */
export function breaking(s: State): number | null {
  if (!s.breakout) return null;
  const since = s.brokeAt >= 0 ? s.time - s.brokeAt : (s.turn - s.breakout.turn) / s.rate;
  return since > -WARNING ? since : null;
}

/** Plays the moments of each weapon that are due, some of them before it strikes. */
function playMoments(s: State, emit: StepContext["emit"]): void {
  const next = upcoming(s);
  s.planned.forEach((strike, k) => {
    const time = k < s.strikes.length ? s.time - s.strikes[k].at : k === s.strikes.length ? -next!.seconds : -Infinity;
    const moments = weaponOf(strike.weapon).moments(strike.plan);
    for (; strike.played < moments.length && moments[strike.played].at <= time; strike.played++) {
      const { sound, pan = 0 } = moments[strike.played];
      if (sound) emit(sound, { pan, pulse: s.pulse, song: s.song });
    }
  });
}

/** Takes the tiles off the board that a weapon has reached. */
function clear(s: State, emit: StepContext["emit"]): void {
  const now = s.strikes[s.strikes.length - 1];
  if (!now) return;
  const { cools = 0 } = weaponOf(now.weapon);
  for (; now.gone < now.hits.length && now.hits[now.gone].at <= s.time - now.at; now.gone++) {
    const { tile, owner, burn = 0 } = now.hits[now.gone];
    s.since[tile] = s.time;
    s.cools[tile] = cools;
    if (burn) s.burnsUntil[tile] = now.turn + Math.round(burn * s.board.area);
    if (owner === FREE) continue;
    if (now.knocked++ % clatter(s.board.area) === 0) emit("clatter", { pan: sideOf(s.board, tile) * 0.8, pulse: s.pulse, song: s.song });
    s.owner[tile] = FREE;
    s.fighters[owner].land--;
  }
}

/** The cat comes down in the middle of the circle, and everything on it flies off. */
function slam(s: State, emit: StepContext["emit"]): void {
  const at = s.filledAt + GLOAT;
  if (s.ending !== "cat" || s.time < at) return;
  const { tiles } = s.board;
  const center = (s.board.next.length - 1) / 2;
  if (!s.slam) {
    const away = Float64Array.from(s.board.next, (_, t) => distance(s.board, t, center));
    s.slam = { at, tiles: [...tiles].sort((a, b) => away[a] - away[b]), gone: 0 };
    emit("swat", { swat: 0, pan: 0, pulse: s.pulse, song: s.song });
  }
  // The shock spreads evenly, so the number of tiles it has reached grows with the square of the time.
  const reached = Math.min(1, (s.time - at) / SHOCK) ** 2 * tiles.length;
  const [winner] = standing(s);
  for (const all = s.slam.tiles; s.slam.gone < reached; s.slam.gone++) {
    if (s.slam.gone % Math.ceil(tiles.length / 3) === 0) emit("clatter", { pan: 0, pulse: s.pulse, song: s.song });
    s.owner[all[s.slam.gone]] = FREE;
    winner.land--;
  }
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  s.time = time + dt;
  // The video runs on for a moment after the battle.
  if (isFinished(s)) {
    slam(s, emit);
    if (s.ending === "flood" && s.brokeAt < 0 && s.floodAt < 0 && s.time >= s.filledAt + BREATH) {
      s.floodAt = s.time;
      emit("flood", { pulse: s.pulse, song: s.song });
    }
    return;
  }
  if (s.time < INTRO) {
    if (s.countdown < 3 && s.time >= s.countdown * track.BEAT) emit("count", { n: 3 - s.countdown++, song: s.song });
    return;
  }
  if (s.countdown === 3) {
    emit("go", { song: s.song });
    s.countdown++;
  }

  const left = standing(s).length;
  playMoments(s, emit);
  for (const time = breaking(s) ?? -Infinity; CRACKS[s.cracked] <= time; s.cracked++) emit("crack", { crack: s.cracked + 1 });
  clear(s, emit);
  if (s.hold > 0) s.hold -= dt;
  else {
    s.turn += dt * (left > 1 ? s.rate : s.lapRate);
    showMoves(s, emit);
    for (; s.rampages[s.rampaged]?.from <= s.turn; s.rampaged++) {
      const { start } = s.fighters[s.rampages[s.rampaged].fighter];
      emit("rampage", { pan: sideOf(s.board, start), pulse: s.pulse, song: s.song });
    }
    const leader = leaderOf(s.fighters.map((f) => f.land), s.leader, s.board.tiles.length);
    if (leader !== s.leader && s.leader >= 0 && s.fighters[s.leader].outAt < 0) s.pendingLead = leader;
    s.leader = leader;
    if (isFinished(s)) {
      s.filledAt = s.time;
      emit("resolve", { song: s.song });
      return;
    }
  }

  // The soundtrack's clock. The music fills out with every knockout.
  while (s.time >= INTRO + (s.pulse * track.BEAT) / 4) {
    if (s.pulse % 16 === 0) s.intensity = left > 2 ? Math.min(2, 1 + s.fallen.length) : 3;
    emit("beat", { pulse: s.pulse, intensity: s.intensity, song: s.song });
    if (s.pendingLead >= 0) {
      emit("lead", { pan: sideOf(s.board, s.fighters[s.pendingLead].start), pulse: s.pulse, song: s.song });
    }
    s.pendingLead = -1;
    s.pulse++;
  }
}

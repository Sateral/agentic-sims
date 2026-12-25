import { z } from "zod";
import { maths, track, type InitContext, type Rng, type StepContext } from "@reels/core";
import { music, pickBand } from "@reels/tunes";
import { barAt, fight, leaderOf, STRUCK, type Battle, type Move, type Strike } from "./battle";
import { distance, FREE, makeBoard, type Board } from "./board";
import { FIGHTER_IDS, fighterOf, FIGHTERS, type FighterId } from "./fighters";
import type { Rampage } from "./rampage";
import { WEAPON_IDS, weaponOf, WEAPONS, type WeaponId } from "./weapons";
import type { Schedule } from "./weapons/schedule";
import type { Hit } from "./weapons/weapon";

const SLOTS = ["first", "second", "third", "fourth"] as const;
/** The settings that say which weapons strike, in this order. */
export const ATTACKS = ["attack1", "attack2", "attack3", "attack4"] as const;
/** How many weapons an automatic video gets, each as likely as the others: usually one or two. */
const WEAPON_COUNTS = [0, 1, 1, 1, 2, 2, 2, 3];
const PAINT_STYLES = ["grow", "fade", "instant"] as const;
const CAST = FIGHTER_IDS.filter((id) => fighterOf(id).automatic);
export const THEMES = ["embers", "graphite", "bright", "dark"] as const;
const fighter = (value: FighterId, title: string) =>
  z.enum(FIGHTER_IDS).default(value).meta({ title, labels: Object.fromEntries(FIGHTER_IDS.map((id) => [id, FIGHTERS[id].name])) });

const attack = (title: string, description?: string) =>
  z.enum(["none", ...WEAPON_IDS]).default("none").meta({
    title,
    description,
    labels: { none: "Nothing", ...Object.fromEntries(WEAPON_IDS.map((id) => [id, WEAPONS[id].name])) },
  });

export const params = z.object({
  fighters: z.number().int().min(2).max(4).default(4).meta({ title: "Fighters" }),
  first: fighter("lightning", "Fighter 1"),
  second: fighter("bubbles", "Fighter 2"),
  third: fighter("rays", "Fighter 3"),
  fourth: fighter("rocket", "Fighter 4"),
  /** Only the starting spots are chosen; the battle always runs for real. */
  winner: z.enum(["any", ...SLOTS]).default("any").meta({
    title: "Winner",
    description: "Looks for starting spots this fighter wins from. The battle itself is never faked, so in rare matchups someone else wins.",
    labels: { any: "Anyone", first: "Fighter 1", second: "Fighter 2", third: "Fighter 3", fourth: "Fighter 4" },
  }),
  size: z.number().int().min(17).max(241).default(181).meta({ title: "Board size", description: "Squares across the circle." }),
  /** Seconds from GO until only one fighter is left, without the pauses at knockouts. */
  battleSeconds: z.number().min(10).max(48).default(36).meta({ title: "Battle length", unit: "s" }),
  attack1: attack("Attack 1", "Weapons strike in this order. When, and who gets hit, is luck."),
  attack2: attack("Attack 2"),
  attack3: attack("Attack 3"),
  attack4: attack("Attack 4"),
  /** Only for videos from before there were weapons, which had a cat that always came at the same times. */
  cats: z.number().int().min(0).max(2).default(0).meta({ title: "Cat attacks", hidden: true }),
  ending: z.enum(["cat", "plain", "flood"]).default("plain").meta({
    title: "Ending",
    description: "Once the winner owns the circle, a giant paw can come down on it, or the winner breaks out and covers the whole screen.",
    labels: { cat: "The cat wins", plain: "The winner celebrates", flood: "The winner breaks out" },
  }),
  duel: z.enum(["surges", "even"]).default("surges").meta({
    title: "Final duel",
    description: "With surges, the last two take turns painting faster, so land swings back and forth.",
    labels: { surges: "Surges", even: "Even" },
  }),
  rampages: z.enum(["on", "off"]).default("on").meta({
    title: "Rampages",
    description: "Now and then a fighter goes wild and paints four times as fast. Who and when is luck.",
    labels: { on: "Now and then", off: "Never" },
  }),
  taken: z.enum(["safe", "open"]).default("safe").meta({
    title: "Taken squares",
    description: "Without a safe time, two fighters can get stuck swapping the same square.",
    labels: { safe: "Safe for a moment", open: "Can be taken back at once" },
  }),
  lines: z.enum(["thin", "thick"]).default("thin").meta({
    title: "Lines",
    description: "Thin lines are erratic and cut everything to pieces. Thick ones swell after they strike, and are easier to follow.",
    labels: { thin: "Thin and erratic", thick: "Thick and clear" },
  }),
  paint: z.enum(PAINT_STYLES).default("grow").meta({
    title: "Square style",
    description: "How a square takes on a new colour.",
    labels: { grow: "Grow", fade: "Fade", instant: "Instant" },
  }),
  paintSeconds: z.number().min(0.1).max(1.5).default(0.4).meta({
    title: "Square speed",
    unit: "s",
    description: "How long growing or fading takes. Instant ignores it.",
  }),
  music,
  /** Picks the key, chords and pattern of the soundtrack. */
  song: z.number().int().min(0).max(999).default(0).meta({ title: "Song number" }),
  look: z.enum(THEMES).default("embers").meta({
    title: "Look",
    description: "In Embers, land that nobody fights over goes dim and only the borders stay lit.",
    labels: { embers: "Embers", graphite: "Graphite", bright: "Bright", dark: "First dark look" },
  }),
});
export type Params = z.infer<typeof params>;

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
/**
 * Starting spots to try when looking for a good battle on a coarse board without weapons, as in the oldest videos.
 * Everywhere else there is one battle for each seed, and `casting` skips the dull ones.
 */
const ATTEMPTS = 60;
const FINE = 4000;
/** Tries after which any winner is fine, so that every choice of settings still gives a video. */
const GIVE_UP = 300;

export interface State {
  board: Board;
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

/** The weapons of a video, in order. */
export const attacksOf = (p: Params) => ATTACKS.map((key) => p[key]).filter((id): id is WeaponId => id !== "none");
const activeSlots = (p: Params) => SLOTS.slice(0, p.fighters);

export function vary(rng: Rng): Partial<Params> {
  const pool = [...CAST];
  const draw = () => pool.splice(rng.int(0, pool.length - 1), 1)[0];
  const fighters = rng.pick([4, 4, 4, 3]);
  return {
    fighters,
    first: draw(),
    second: draw(),
    third: draw(),
    fourth: draw(),
    // These two were picked here once. The draws stay, so that every seed keeps its other values.
    ...(rng.next(), rng.next(), {}),
    ending: "cat",
    battleSeconds: rng.range(33, 39),
    song: rng.int(0, 999),
    paint: rng.pick(PAINT_STYLES),
    music: pickBand(rng),
    ...varyAttacks(rng),
  };
}

/** A few weapons or none, all different while there are enough of them. */
function varyAttacks(rng: Rng): Partial<Params> {
  const count = rng.pick(WEAPON_COUNTS);
  let bag: WeaponId[] = [];
  return Object.fromEntries(ATTACKS.map((key, k) => {
    if (k >= count) return [key, "none"];
    if (!bag.length) bag = [...WEAPON_IDS];
    return [key, bag.splice(rng.int(0, bag.length - 1), 1)[0]];
  }));
}

export function fit(params: Params, keep: ReadonlySet<string>): Params {
  const p = { ...params };
  // A video from before there were weapons gets none when it is made again. Without a cat in the battle, one at
  // the end would come from nowhere, so the winner gets the last word.
  if (keep.has("cats")) for (const key of ATTACKS) if (!keep.has(key)) p[key] = "none";
  if (!p.cats && !attacksOf(p).includes("cat") && p.ending === "cat" && !keep.has("ending")) p.ending = "flood";
  if (p.winner !== "any" && SLOTS.indexOf(p.winner) >= p.fighters) {
    if (!keep.has("winner")) p.winner = "any";
    else if (!keep.has("fighters")) p.fighters = SLOTS.indexOf(p.winner) + 1;
    else throw new Error("The winner has to be one of the fighters");
  }
  // Kept fighters claim their place first; the others make way.
  const slots = activeSlots(p);
  const taken = new Set<FighterId>();
  for (const slot of [...slots.filter((s) => keep.has(s)), ...slots.filter((s) => !keep.has(s))]) {
    if (taken.has(p[slot])) {
      if (keep.has(slot)) throw new Error("Every fighter needs its own algorithm");
      p[slot] = FIGHTER_IDS.find((id) => !taken.has(id) && !slots.some((s) => keep.has(s) && p[s] === id))!;
    }
    taken.add(p[slot]);
  }
  return p;
}

/** Lower is better, 0 is a battle with everything. Every number comes from the battle itself. */
function score(b: Battle, tiles: number): number {
  const end = b.knockouts[b.knockouts.length - 1];
  const gaps = b.knockouts.map((t, i) => (t - (b.knockouts[i - 1] ?? 0)) / end);
  // The knockouts should come one at a time, with a real duel before the last one.
  let s = gaps.reduce((sum, gap) => sum + Math.max(0, 0.14 - gap) * 4, 0);
  s += 0.3 * Math.max(0, 2 - b.leadChanges);
  // The winner should have been behind.
  s += 8 * Math.max(0, 0.04 - b.deficit / tiles);
  // Every weapon should find a real battle, and not come right on top of a knockout.
  s += 2 * (b.schedule.length - b.strikes.length);
  for (const { turn, lost } of b.strikes) {
    s += 6 * Math.max(0, 0.06 - Math.min(...b.knockouts.map((t) => Math.abs(t - turn))) / end);
    s += 5 * Math.max(0, 0.1 - lost / tiles);
  }
  return s;
}

/** The last battle that was looked for. The dashboard plays the same one several times, and finding it takes seconds. */
let latest: { key: string; battle: Battle } | null = null;

function findBattle(p: Params, ids: FighterId[], board: Board, rng: Rng): Battle {
  const wanted = p.winner === "any" ? -1 : SLOTS.indexOf(p.winner);
  // The first number stands for the seed.
  let turned = rng.range(0, Math.PI * 2);
  const key = JSON.stringify([turned, ids, wanted, p.size, attacksOf(p), p.cats, p.taken, p.duel, p.lines, p.rampages]);
  if (latest?.key === key) return latest.battle;
  const middle = (p.size - 1) / 2;
  let best: Battle | null = null;
  let least = Infinity;
  const attempts = board.tiles.length < FINE && !attacksOf(p).length ? ATTEMPTS : 1;
  for (let i = 0; !best || (i < attempts && least > 0.25); i++) {
    if (i > 0) turned = rng.range(0, Math.PI * 2);
    const places = ids.map((_, k) => k);
    for (let k = places.length - 1; k > 0; k--) {
      const j = rng.int(0, k);
      [places[k], places[j]] = [places[j], places[k]];
    }
    const out = rng.range(0.5, 0.75) * middle;
    const starts = places.map((k) => {
      const angle = turned + (k * Math.PI * 2) / ids.length;
      return Math.round(middle + out * maths.sin(angle)) * p.size + Math.round(middle + out * maths.cos(angle));
    });
    const battle = fight(board, ids, starts, rng.fork(`battle${i}`), i < GIVE_UP ? wanted : -1, { weapons: attacksOf(p), cats: p.cats, safe: p.taken === "safe", surges: p.duel === "surges", rampages: p.rampages === "on", thick: p.lines === "thick" });
    if (!battle) continue;
    const s = score(battle, board.tiles.length);
    if (s < least) [least, best] = [s, battle];
  }
  latest = { key, battle: best };
  return best;
}

export function init(p: Params, { rng }: InitContext): State {
  const ids = activeSlots(p).map((slot) => p[slot]);
  const board = makeBoard(p.size);
  const best = findBattle(p, ids, board, rng);
  const decided = best.knockouts[best.knockouts.length - 1];
  const state: State = {
    board,
    fighters: ids.map((id, i) => ({ id, name: fighterOf(id).name, start: best.starts[i], land: 0, outAt: -1 })),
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

/** Share of the circle a fighter needs right now to stay in. */
export const bar = (s: State) => barAt(s.turn, s.board.tiles.length, s.schedule);

export const standing = (s: State) => s.fighters.filter((f) => f.outAt < 0);

export function isFinished(s: State): boolean {
  return s.shown === s.moves.length;
}

/** Plays the moves that are due. Stops at a knockout, to hold the picture, and for a weapon. */
function showMoves(s: State, emit: StepContext["emit"]): void {
  while (!isFinished(s) && s.moves[s.shown].turn <= s.turn) {
    const { turn, fighter: i, tile } = s.moves[s.shown++];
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
    tiles.sort((a, b) => distance(s.board.width, a, f.start) - distance(s.board.width, b, f.start));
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
    if (burn) s.burnsUntil[tile] = now.turn + Math.round(burn * s.board.tiles.length);
    if (owner === FREE) continue;
    if (now.knocked++ % clatter(s.board.tiles.length) === 0) emit("clatter", { pan: ((tile % s.board.width) / s.board.width - 0.5) * 0.8, pulse: s.pulse, song: s.song });
    s.owner[tile] = FREE;
    s.fighters[owner].land--;
  }
}

/** The cat comes down in the middle of the circle, and everything on it flies off. */
function slam(s: State, emit: StepContext["emit"]): void {
  const at = s.filledAt + GLOAT;
  if (s.ending !== "cat" || s.time < at) return;
  const { width, tiles } = s.board;
  const center = (s.board.next.length - 1) / 2;
  if (!s.slam) {
    const away = Float64Array.from(s.board.next, (_, t) => distance(width, t, center));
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
    if (s.ending === "flood" && s.floodAt < 0 && s.time >= s.filledAt + BREATH) {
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
  clear(s, emit);
  if (s.hold > 0) s.hold -= dt;
  else {
    s.turn += dt * (left > 1 ? s.rate : s.lapRate);
    showMoves(s, emit);
    for (; s.rampages[s.rampaged]?.from <= s.turn; s.rampaged++) {
      const { start } = s.fighters[s.rampages[s.rampaged].fighter];
      emit("rampage", { pan: (start % s.board.width) / s.board.width - 0.5, pulse: s.pulse, song: s.song });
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
      const start = s.fighters[s.pendingLead].start % s.board.width;
      emit("lead", { pan: start / s.board.width - 0.5, pulse: s.pulse, song: s.song });
    }
    s.pendingLead = -1;
    s.pulse++;
  }
}

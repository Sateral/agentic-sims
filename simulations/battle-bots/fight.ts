import type { Rng, StepContext } from "@reels/core";
import { angleTo, ARENA, bump, closest, distance, inside, keepIn, move, push, RADIUS, turnTo, type Body, type Point } from "./arena";
import type { BotKind } from "./bots/bot";
import { planVisits, type Planned } from "./surprises/schedule";
import type { Surprise, Visit } from "./surprises/surprise";

/** Seconds before the same blade can hurt the same bot again. */
const AGAIN = 0.36;
/** Blades closer than this knock each other away. */
const CLASH = 40;
/** How long the picture stands still, and how slowly it goes on, after a hit and after a knockout. */
const FREEZE = { light: 0, heavy: 0.05, huge: 0.085 };
const SLOW = { seconds: 0.45, pace: 0.25 };

export interface Bot<Own = unknown> extends Body {
  /** Its place in the list of bots of this fight. */
  index: number;
  kind: BotKind;
  /** Starts at `Fight.health`; out at 0. */
  health: number;
  /** Where its weapon points. */
  angle: number;
  /** 1 or -1: which way round its weapon goes. A clash turns it. */
  spin: number;
  /** Where its eyes point. */
  look: number;
  /** Up to 1 right after a hit, then fades. */
  hurt: number;
  /** When each of the others last hit it. */
  hitAt: number[];
  /** What this kind of bot has to remember. */
  own: Own;
}

/** Steel that hurts whoever it touches. */
export interface Blade {
  from: Point;
  to: Point;
  /** Half its width. */
  radius: number;
  damage: number;
  /** Speed it gives to whoever it hits. */
  push: number;
}

export interface Bullet extends Body {
  by: Bot;
  damage: number;
}

export interface Hit extends Point {
  damage: number;
  push: number;
  /** Direction of the push. When left out it is away from the attacking bot, or from the place of the hit. */
  angle?: number;
}

/** What is settled before a fight begins. */
export interface Rules {
  health: number;
  /** Seconds after which hits start to hurt more and more, so that every fight ends. */
  late: number;
  /** Share of its full health that a bot gets back for knocking another one out. */
  repair: number;
  surprises: Surprise[];
}

export interface Fight {
  /** Seconds fought. Stands still or runs slowly for a moment when something big happens. */
  time: number;
  bots: Bot[];
  bullets: Bullet[];
  health: number;
  late: number;
  repair: number;
  winner: Bot | null;
  /** What will come in and get in the way, in order of time, and what is there right now. */
  coming: Planned[];
  visit: Visit | null;
  /** While it lasts, bots see no rivals and nothing hurts. */
  truce: boolean;
  /** Beats of the music since the video began, for whoever wants to dance. */
  beat: number;
  /** Seconds left to stand still, and to run slowly. */
  freeze: number;
  slow: number;
  clashAt: number;
  rng: Rng;
  emit: StepContext["emit"];
}

export function startFight(kinds: BotKind[], { health, late, repair, surprises }: Rules, rng: Rng): Fight {
  const [x, y] = [180, 220];
  const corners = [
    { x: ARENA.left + x, y: ARENA.top + y },
    { x: ARENA.right - x, y: ARENA.bottom - y },
    { x: ARENA.right - x, y: ARENA.top + y },
    { x: ARENA.left + x, y: ARENA.bottom - y },
  ];
  // Two bots start in opposite corners.
  const places = shuffled(corners.slice(0, kinds.length), rng);
  const bots = kinds.map((kind, index): Bot => {
    const bot: Bot = {
      ...places[index], index, kind, health, vx: 0, vy: 0, angle: rng.range(0, 2 * Math.PI), spin: rng.sign(), look: 0, hurt: 0,
      hitAt: kinds.map(() => -1), own: kind.start(rng),
    };
    push(bot, rng.range(0, 2 * Math.PI), kind.speed);
    return bot;
  });
  return {
    time: 0, bots, bullets: [], health, late, repair, winner: null, coming: planVisits(surprises, rng), visit: null, truce: false, beat: 0, freeze: 0, slow: 0, clashAt: -1,
    rng, emit: () => {},
  };
}

function shuffled<T>(items: T[], rng: Rng): T[] {
  const left = [...items];
  return items.map(() => left.splice(rng.int(0, left.length - 1), 1)[0]);
}

export const standing = (fight: Fight) => fight.bots.filter((bot) => bot.health > 0);
export const rivals = (fight: Fight, me: Bot) => fight.bots.filter((bot) => bot !== me && bot.health > 0);
/** Nobody can be hurt any more, or for now. */
export const peace = (fight: Fight) => fight.truce || fight.winner !== null;

/** A sound, and with `ring` a wave around the bot, for something only this kind does. */
export function announce(fight: Fight, me: Bot, what: string, ring = false): void {
  fight.emit(`${me.kind.id}:${what}`, { x: me.x, y: me.y, color: me.kind.color, ring: ring ? 240 : 0 });
}

/** A bot, or something that came in from outside, hits `target`. */
export function strike(fight: Fight, by: Bot | Visit, target: Bot, { x, y, damage, push: speed, angle = angleTo("x" in by ? by : { x, y }, target) }: Hit): void {
  if (peace(fight) || target.health <= 0) return;
  const dealt = damage * (1 + Math.max(0, fight.time - fight.late) / 8);
  target.health = Math.max(0, target.health - dealt);
  push(target, angle, speed);
  const force = damage > 14 ? "huge" : damage > 5 ? "heavy" : "light";
  // A burst of bullets makes a bot glow, not blink.
  target.hurt = Math.max(target.hurt, force === "light" ? 0.35 : 1);
  fight.freeze = Math.max(fight.freeze, FREEZE[force]);
  fight.emit("hit", { x, y, damage: dealt, force, color: by.kind.color, bot: target.index });
  if (target.health > 0) return;
  fight.slow = SLOW.seconds;
  fight.emit("out", { x: target.x, y: target.y, color: target.kind.color, bot: target.index });
  if ("x" in by) mend(fight, by);
  const left = standing(fight);
  if (left.length === 1) fight.winner = left[0];
}

/** Whoever knocks another one out repairs itself with what is left of it. */
function mend(fight: Fight, me: Bot): void {
  const before = me.health;
  if (before > 0) me.health = Math.min(fight.health, before + fight.repair * fight.health);
  if (me.health > before) fight.emit("mend", { x: me.x, y: me.y, color: me.kind.color, amount: me.health - before });
}

export function stepFight(fight: Fight, real: number): void {
  if (fight.freeze > 0) {
    fight.freeze -= real;
    return;
  }
  const dt = fight.slow > 0 ? real * SLOW.pace : real;
  fight.slow -= real;
  fight.time += dt;
  for (const me of standing(fight)) act(fight, me, dt);
  const left = standing(fight);
  left.forEach((a, i) => {
    for (const b of left.slice(i + 1)) {
      const speed = bump(a, b);
      if (speed > 120) fight.emit("bump", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, speed });
    }
  });
  swing(fight);
  fly(fight, dt);
  interfere(fight, dt);
}

/** Lets in what is due, one at a time, and lets it do what it came for. Nothing new comes once there is a winner. */
function interfere(fight: Fight, dt: number): void {
  if (!fight.visit) {
    if (fight.winner || !(fight.coming[0]?.at <= fight.time)) return;
    const { kind } = fight.coming.shift()!;
    fight.visit = { kind, time: 0, own: kind.start(fight) };
  }
  const { visit } = fight;
  visit.time += dt;
  visit.kind.act({ fight, visit, dt });
  fight.bots.forEach(keepIn);
  if (visit.time < visit.kind.seconds) return;
  fight.visit = null;
  fight.truce = false;
}

/** One bot decides what to do, and moves. */
function act(fight: Fight, me: Bot, dt: number): void {
  let target: Bot | null = null;
  if (!fight.truce) for (const bot of rivals(fight, me)) if (!target || distance(me, bot) < distance(me, target)) target = bot;
  if (target) me.look = turnTo(me.look, angleTo(me, target), 9 * dt);
  me.hurt = Math.max(0, me.hurt - 5 * dt);
  const { speed, grip = 3.2 } = me.kind.act({ fight, me, target, dt });
  // Hits throw a bot off its speed, and it eases back.
  const now = Math.sqrt(me.vx * me.vx + me.vy * me.vy) || 1;
  const change = 1 + (speed / now - 1) * Math.min(1, grip * dt);
  me.vx *= change;
  me.vy *= change;
  if (move(me, dt)) {
    fight.emit("wall", { x: me.x, y: me.y, speed: now });
    me.kind.bounced?.(me, fight);
  }
}

/** Blades cut whoever they touch, and knock each other away. */
function swing(fight: Fight): void {
  if (peace(fight)) return;
  const armed = standing(fight).map((me) => ({ me, blades: me.kind.blades?.(me) ?? [] }));
  armed.forEach(({ me, blades }, i) => {
    for (const other of armed.slice(i + 1)) {
      const at = fight.time > fight.clashAt + 0.3 && meeting(blades, other.blades);
      if (!at) continue;
      fight.clashAt = fight.time;
      me.spin *= -1;
      other.me.spin *= -1;
      push(me, angleTo(other.me, me), 420);
      push(other.me, angleTo(me, other.me), 420);
      fight.freeze = Math.max(fight.freeze, FREEZE.heavy);
      fight.emit("clash", at);
    }
  });
  for (const { me, blades } of armed) {
    for (const blade of blades) {
      for (const target of rivals(fight, me)) {
        const at = closest(blade.from, blade.to, target);
        if (distance(at, target) > RADIUS + blade.radius || fight.time < target.hitAt[me.index] + AGAIN) continue;
        target.hitAt[me.index] = fight.time;
        strike(fight, me, target, { x: (at.x + target.x) / 2, y: (at.y + target.y) / 2, damage: blade.damage, push: blade.push });
      }
    }
  }
}

function meeting(some: Blade[], others: Blade[]): { x: number; y: number } | null {
  for (const a of some) {
    for (const b of others) {
      for (const [p, line] of [[a.to, b], [b.to, a]] as const) {
        const at = closest(line.from, line.to, p);
        if (distance(at, p) < CLASH) return { x: at.x, y: at.y };
      }
    }
  }
  return null;
}

function fly(fight: Fight, dt: number): void {
  fight.bullets = fight.bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    const { x, y, by, damage } = bullet;
    if (!inside(bullet)) {
      if (!fight.winner) fight.emit("miss", { x: Math.max(ARENA.left, Math.min(ARENA.right, x)), y: Math.max(ARENA.top, Math.min(ARENA.bottom, y)), color: by.kind.color });
      return false;
    }
    const target = rivals(fight, by).find((bot) => distance(bot, bullet) < RADIUS);
    if (target) strike(fight, by, target, { x, y, damage, push: 55, angle: angleTo({ x: 0, y: 0 }, { x: bullet.vx, y: bullet.vy }) });
    return !target;
  });
}

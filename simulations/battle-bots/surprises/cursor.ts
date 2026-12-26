import { maths } from "@reels/core";
import { CHALK, clamp, easeOut, label, type Shape } from "@reels/drawing";
import { along, angleTo, ARENA, distance, PICTURE, push, RADIUS, type Point } from "../arena";
import { rivals, standing, strike, type Bot, type Fight } from "../fight";
import { streak } from "../sweep";
import { defineSurprise, due, tell, type Visit } from "./surprise";

/** Seconds at which it changes its mind, clicks, lets go, and is gone. */
const TURN = 0.95;
const CLICK = 1.6;
const THROW = 3.3;
const GONE = 4.1;
const HOME = { x: PICTURE.right + 160, y: 1700 };
const MIDDLE = { x: (ARENA.left + ARENA.right) / 2, y: (ARENA.top + ARENA.bottom) / 2 };
/** Half the size of the loop it drags a bot around, and how fast that goes at first and at last, in radians per second. */
const LOOP = { x: 330, y: 430, slow: 3.5, fast: 9 };
/** What it costs to be hit by a bot on a string, and by a thrown one, in shares of full health. */
const DRAGGED = { share: 0.07, push: 1100, again: 0.5 };
const THROWN = { share: 0.15, self: 0.08, speed: 2700, push: 1300, seconds: 0.8 };

interface Own extends Point {
  /** The one it goes for at first, and the one it takes. */
  maybe: Bot;
  pick: Bot;
  /** Where on its loop it is. */
  angle: number;
  way: number;
  /** When each of the others was last hit by the bot on the string. */
  hitAt: number[];
  /** Whether the pick is on its way through the air. */
  flying: boolean;
}

/** It holds a bot, unless that one is out or has already won. */
const holding = (fight: Fight, { time, own }: Visit<Own>) => time >= CLICK && time < THROW && own.pick.health > 0 && !fight.winner;

/** Somebody's mouse cursor comes in, cannot decide, then drags a bot around and throws it at another one. */
export const cursor = defineSurprise<Own>({
  id: "cursor",
  name: "Somebody's mouse",
  news: "Who is clicking???",
  color: CHALK,
  seconds: GONE,

  start(fight) {
    const pick = fight.rng.pick(standing(fight));
    const maybe = fight.rng.pick(rivals(fight, pick));
    return { ...HOME, maybe, pick, angle: 0, way: fight.rng.sign(), hitAt: fight.bots.map(() => -1), flying: false };
  },

  act({ fight, visit, dt }) {
    const { time, own } = visit;
    const { pick } = own;
    if (due(time, dt, CLICK) && pick.health > 0) {
      own.angle = maths.atan2((pick.y - MIDDLE.y) / LOOP.y, (pick.x - MIDDLE.x) / LOOP.x);
      tell(fight, visit, "click", pick, { ring: 200 });
    }
    if (holding(fight, visit)) return drag(fight, visit, dt);
    if (due(time, dt, THROW) && pick.health > 0 && !fight.winner) {
      const goal = fight.rng.pick(rivals(fight, pick));
      pick.vx = pick.vy = 0;
      push(pick, angleTo(pick, goal), THROWN.speed);
      own.flying = true;
      tell(fight, visit, "throw", pick, { ring: 200 });
    }
    if (own.flying) land(fight, visit);
    // A hand is never quite steady.
    const shaky = { x: 14 * maths.sin(time * 9), y: 10 * maths.sin(time * 13) };
    const goal = time >= CLICK ? HOME : time < TURN ? own.maybe : pick;
    const pull = Math.min(1, (time < TURN ? 6 : 9) * dt);
    own.x += (goal.x + shaky.x - own.x) * pull;
    own.y += (goal.y + shaky.y - own.y) * pull;
  },

  spotlight: ({ time }) => 0.5 * clamp(time / 0.3) * clamp((CLICK + 0.2 - time) / 0.2),

  view({ pixi, layer, shine, lights, picture }) {
    const frame: Shape = new pixi.Graphics();
    const file = label(pixi, "", 40, CHALK);
    file.anchor.set(0.5);
    file.style.stroke = { color: 0x08090a, width: 10, join: "round" };
    const arrow = picture(440, 440, (pen) => {
      const points = [[0, 0], [0, 162], [38, 128], [64, 188], [94, 175], [68, 116], [118, 114]];
      const outline = () => {
        pen.beginPath();
        for (const [x, y] of points) pen.lineTo(x, y);
        pen.closePath();
      };
      pen.lineJoin = "round";
      pen.save();
      pen.translate(12, 18);
      outline();
      pen.fillStyle = "rgba(0,0,0,.45)";
      pen.filter = "blur(10px)";
      pen.fill();
      pen.restore();
      outline();
      pen.strokeStyle = "#08090a";
      pen.lineWidth = 20;
      pen.stroke();
      pen.fillStyle = "#f2f1ee";
      pen.fill();
    });
    layer.addChild(frame, file, arrow);

    return (visit, fight) => {
      const { time, own } = visit;
      const { pick } = own;
      const held = holding(fight, visit);
      const pressed = held ? 1 - 0.14 * easeOut((time - CLICK) / 0.08) : 1;
      arrow.position.set(own.x, own.y);
      arrow.scale.set(pressed);
      frame.clear();
      file.visible = held;
      if (own.flying || held) {
        const speed = maths.hypot(pick.vx, pick.vy);
        if (speed > 700) streak(shine, pick, maths.atan2(pick.vy, pick.vx), speed * 0.2, 150, pick.kind.color);
      }
      if (!held) return;
      // The frame around something selected, with a handle at every corner.
      const size = 118 + 60 * (1 - easeOut((time - CLICK) / 0.18));
      frame.rect(pick.x - size, pick.y - size, 2 * size, 2 * size).stroke({ color: CHALK, width: 5, alpha: 0.9 });
      for (const x of [-size, 0, size]) {
        for (const y of [-size, 0, size]) if (x || y) frame.rect(pick.x + x - 12, pick.y + y - 12, 24, 24).fill(CHALK).stroke({ color: 0x08090a, width: 4 });
      }
      file.text = `${pick.kind.name.toLowerCase()}.exe`;
      file.position.set(pick.x, pick.y - size - 40);
      lights.add({ x: pick.x, y: pick.y, size: 520, color: pick.kind.color, alpha: 0.35 });
    };
  },

  sounds: {
    click: () => [{ preset: "wood", note: 84, gain: 0.8 }, { preset: "wood", note: 79, gain: 0.6, delay: 0.09 }, { preset: "slide", note: 60, seconds: 1.6, gain: 0.45, delay: 0.15 }],
    slam: () => [{ preset: "boing", gain: 0.5 }, { preset: "kick", gain: 0.7 }],
    throw: () => [{ preset: "whoosh", gain: 1 }, { preset: "slide", note: 84, seconds: -0.5, gain: 0.45 }],
    land: () => [{ preset: "boom", gain: 0.7 }, { preset: "honk", note: 58, gain: 0.5 }],
  },
});

/** Swings the bot around on a loop, through whoever is in the way. */
function drag(fight: Fight, visit: Visit<Own>, dt: number): void {
  const { time, own } = visit;
  const { pick } = own;
  const since = (time - CLICK) / (THROW - CLICK);
  own.angle += own.way * (LOOP.slow + (LOOP.fast - LOOP.slow) * since) * dt;
  const goal = { x: MIDDLE.x + LOOP.x * maths.cos(own.angle), y: MIDDLE.y + LOOP.y * maths.sin(own.angle) };
  // It starts wherever the bot is, and is on the loop a moment later.
  const pull = Math.min(1, (6 + 60 * since) * dt);
  const from = { x: pick.x, y: pick.y };
  pick.x += (goal.x - pick.x) * pull;
  pick.y += (goal.y - pick.y) * pull;
  pick.vx = (pick.x - from.x) / dt;
  pick.vy = (pick.y - from.y) / dt;
  own.x = pick.x + 14;
  own.y = pick.y + 10;
  for (const other of rivals(fight, pick)) {
    if (distance(pick, other) > 2 * RADIUS + 14 || fight.time < own.hitAt[other.index] + DRAGGED.again) continue;
    own.hitAt[other.index] = fight.time;
    const at = along(pick, angleTo(pick, other), RADIUS);
    strike(fight, pick, other, { ...at, damage: fight.health * DRAGGED.share, push: DRAGGED.push });
    tell(fight, visit, "slam", at, { sparks: 24, shake: 12 });
  }
}

/** A thrown bot hurts whoever it hits, and itself a little. */
function land(fight: Fight, visit: Visit<Own>): void {
  const { time, own } = visit;
  const { pick } = own;
  if (time > THROW + THROWN.seconds) own.flying = false;
  const other = rivals(fight, pick).find((bot) => distance(pick, bot) < 2 * RADIUS + 14);
  if (!other || !own.flying) return;
  own.flying = false;
  const at = along(pick, angleTo(pick, other), RADIUS);
  strike(fight, pick, other, { ...at, damage: fight.health * THROWN.share, push: THROWN.push });
  strike(fight, visit, pick, { ...at, damage: fight.health * THROWN.self, push: 500 });
  tell(fight, visit, "land", at, { sparks: 50, ring: 300, shake: 22 });
}

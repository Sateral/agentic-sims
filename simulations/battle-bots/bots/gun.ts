import { maths } from "@reels/core";
import { along, angleTo, push, turnTo } from "../arena";
import { announce } from "../fight";
import { defineBot } from "./bot";
import { block, box, css, IRON, solid, STEEL } from "../paint";

const COLOR = 0x5dff8f;
const BURST = { shots: 16, every: 0.055, rest: [1.2, 1.8] };
const BULLET = { speed: 1700, damage: 1.8, spread: 0.16 };
/** The two barrels, to the sides of the middle line, and where they end. */
const SIDE = 26;
const MUZZLE = 162;
/** Seconds a barrel stays back and lit after a shot. */
const KICK = 0.05;

interface Own {
  /** Shots left in this burst. */
  shots: number;
  /** Seconds until the next shot or burst. */
  wait: number;
  /** The barrel that fired last, 1 or -1, and when. */
  side: number;
  firedAt: number;
}

/** Keeps its two barrels on the nearest rival and fires in bursts. Each shot kicks it backwards. */
export const gun = defineBot<Own>({
  id: "gun",
  name: "Gun",
  color: COLOR,
  speed: 470,
  duel: 0.93,
  start: (rng) => ({ shots: 0, wait: rng.range(0.8, 1.4), side: 1, firedAt: -1 }),

  act({ fight, me, target, dt }) {
    const { own } = me;
    own.wait -= dt;
    if (!target) return { speed: 470 };
    me.angle = turnTo(me.angle, angleTo(me, target), 7 * dt);
    if (own.wait > 0) return { speed: 470 };
    if (own.shots === 0) own.shots = BURST.shots;
    own.shots--;
    own.side *= -1;
    own.firedAt = fight.time;
    own.wait = own.shots ? BURST.every : fight.rng.range(BURST.rest[0], BURST.rest[1]);
    const way = me.angle + fight.rng.range(-BULLET.spread / 2, BULLET.spread / 2);
    fight.bullets.push({
      ...along(along(me, me.angle, MUZZLE - 12), me.angle + Math.PI / 2, SIDE * own.side),
      vx: maths.cos(way) * BULLET.speed, vy: maths.sin(way) * BULLET.speed, by: me, damage: BULLET.damage,
    });
    push(me, me.angle, -34);
    announce(fight, me, "shot");
    return { speed: 470 };
  },

  view({ layer, shine, lights, picture }) {
    const barrels = [1, -1].map(() =>
      picture(2 * MUZZLE + 20, 60, (pen) => {
        block(pen, 100, -10, MUZZLE - 110, 20, STEEL, { corner: 0 });
        block(pen, MUZZLE - 20, -14, 20, 28, IRON, { corner: 4 });
        block(pen, 52, -17, 56, 34, IRON);
        solid(pen, box(88, -17, 10, 34, 0), { ...STEEL, base: css(COLOR) }, { ink: 0 });
      }),
    );
    layer.addChild(...barrels);
    return (me, { time }) => {
      const kick = Math.max(0, 1 - (time - me.own.firedAt) / KICK);
      barrels.forEach((barrel, i) => {
        const side = i ? -1 : 1;
        const back = side === me.own.side ? kick : 0;
        const middle = along(me, me.angle + Math.PI / 2, SIDE * side);
        const at = along(middle, me.angle, -12 * back);
        barrel.position.set(at.x, at.y);
        barrel.rotation = me.angle;
        if (!back) return;
        const muzzle = along(middle, me.angle, MUZZLE + 8);
        const points = Array.from({ length: 10 }, (_, k) => along(muzzle, me.angle + (k * Math.PI) / 5, k % 2 ? 11 : k ? 34 : 84));
        shine.poly(points.flatMap(({ x, y }) => [x, y])).fill({ color: 0xfff0b8, alpha: back });
        lights.add({ ...muzzle, size: 190, color: COLOR, alpha: 0.9 * back });
      });
    };
  },

  sounds: { shot: { preset: "bang", gain: 0.24 } },
});

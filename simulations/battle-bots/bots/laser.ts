import { maths } from "@reels/core";
import { along, angleTo, closest, distance, push, RADIUS, toWall, turnTo } from "../arena";
import { announce, rivals, strike } from "../fight";
import { defineBot } from "./bot";
import { bar, css, plate, shades } from "../steel";

const COLOR = 0x3fc4ff;
/** Seconds it charges, and how long before the shot it stops turning, which is the chance to get away. */
const CHARGE = 1;
const LOCK = 0.2;
const BEAM = { seconds: 0.5, radius: 34, damage: 27, push: 1100, rest: [1.2, 1.9] };
const MUZZLE = 172;

interface Own {
  doing: "wait" | "charge" | "beam";
  /** Seconds left of that. */
  left: number;
  /** Who this beam has hit already. */
  burned: number[];
}

/** Charges up while a thin line shows where it will strike, then fires a beam through everyone on that line. */
export const laser = defineBot<Own>({
  id: "laser",
  name: "Laser",
  color: COLOR,
  speed: 470,
  start: (rng) => ({ doing: "wait", left: rng.range(1.4, 2.1), burned: [] }),

  act({ fight, me, target, dt }) {
    const { own } = me;
    own.left -= dt;
    if (!target && own.doing === "charge") Object.assign(own, { doing: "wait", left: 1 });
    if (own.doing === "wait") {
      if (target) me.angle = turnTo(me.angle, angleTo(me, target), 4 * dt);
      if (!target || own.left > 0) return { speed: 470 };
      Object.assign(own, { doing: "charge", left: CHARGE });
      announce(fight, me, "charge");
    } else if (own.doing === "charge") {
      if (target && own.left > LOCK) me.angle = turnTo(me.angle, angleTo(me, target), 5 * dt);
      if (own.left > 0) return { speed: 150 };
      Object.assign(own, { doing: "beam", left: BEAM.seconds, burned: [] });
      push(me, me.angle, -900);
      announce(fight, me, "beam", true);
    } else {
      const end = along(me, me.angle, toWall(me, me.angle));
      for (const bot of rivals(fight, me)) {
        const at = closest(me, end, bot);
        if (own.burned.includes(bot.index) || distance(at, bot) > RADIUS + BEAM.radius) continue;
        own.burned.push(bot.index);
        strike(fight, me, bot, { ...at, damage: BEAM.damage, push: BEAM.push });
      }
      if (own.left <= 0) Object.assign(own, { doing: "wait", left: fight.rng.range(BEAM.rest[0], BEAM.rest[1]) });
    }
    return { speed: 120 };
  },

  spotlight: ({ own }) => (own.doing === "charge" ? Math.min(1, (CHARGE - own.left) / 0.35) : own.doing === "beam" ? Math.min(1, own.left / 0.2) : 0),

  view({ layer, shine, lights, picture }) {
    const cannon = picture(2 * MUZZLE, 80, (pen) => {
      plate(pen, [[52, -34], [128, -26], [168, -30], [168, 30], [128, 26], [52, 34]], shades(pen, -34, 34, ["#a6adba", "#3a3e47", "#111215"]));
      for (let i = 0; i < 4; i++) bar(pen, 84 + i * 19, -24, 9, 48, css(COLOR, 0.4), 4);
    });
    layer.addChild(cannon);
    return (me) => {
      const { own } = me;
      cannon.position.set(me.x, me.y);
      cannon.rotation = me.angle;
      if (own.doing === "wait") return;
      const muzzle = along(me, me.angle, MUZZLE + 6);
      const end = along(me, me.angle, Math.max(MUZZLE + 6, toWall(me, me.angle)));
      const line = (width: number, color: number, alpha: number) => shine.moveTo(muzzle.x, muzzle.y).lineTo(end.x, end.y).stroke({ width, color, alpha, cap: "round" });
      const charge = own.doing === "charge" ? 1 - Math.max(0, own.left) / CHARGE : 1;
      // The coils light up one after the other.
      for (let i = 0; i < 4; i++) if (charge * 4 > i) lights.add({ ...along(me, me.angle, 88 + i * 19), size: 110, color: COLOR, alpha: 0.75 });
      if (own.doing === "charge") {
        line(3 + 3 * charge, COLOR, 0.25 + 0.55 * charge);
        lights.add({ ...muzzle, size: 80 + 200 * charge, color: COLOR, alpha: 0.5 + 0.5 * charge });
        for (let i = 0; i < 12; i++) {
          const far = 170 * (1 - ((charge * 3 + i * 0.29) % 1));
          lights.add({ ...along(muzzle, i * 2.4 + charge * 3, far), size: 26, color: COLOR });
        }
        return;
      }
      const open = Math.min(1, (BEAM.seconds - own.left) / 0.05) * Math.min(1, own.left / 0.16);
      const wide = open * (1 + 0.12 * maths.sin(own.left * 110));
      for (const [width, color, alpha] of [[170, COLOR, 0.16], [112, COLOR, 0.4], [66, COLOR, 0.9], [32, 0xf2fbff, 1]]) line(width * wide, color, alpha);
      for (const [at, size] of [[muzzle, 420], [end, 620]] as const) lights.add({ ...at, size: size * wide, color: COLOR });
    };
  },

  sounds: {
    charge: { preset: "charge", note: 48, seconds: CHARGE, gain: 0.5 },
    beam: () => [{ preset: "laser", note: 40, seconds: BEAM.seconds, gain: 0.75 }, { preset: "boom", gain: 0.5 }],
  },
});

import { along, angleTo, push, RADIUS, turnTo } from "../arena";
import { announce } from "../fight";
import { defineBot } from "./bot";
import { bar, css, gunmetal, plate, shades } from "./steel";
import { sweep } from "./sweep";

const COLOR = 0xffc53d;
const REACH = 270;
const SPIN = 5.2;
/** It stops and points at its rival, then charges. */
const AIM = 0.42;
const CHARGE = { seconds: 0.3, speed: 2300, rest: [2.1, 3.1] };

interface Own {
  doing: "swing" | "aim" | "charge";
  /** Seconds left of that. */
  left: number;
}

/** One long blade, turning. Now and then it takes aim and charges across the arena. */
export const sword = defineBot<Own>({
  id: "sword",
  name: "Sword",
  color: COLOR,
  speed: 470,
  start: (rng) => ({ doing: "swing", left: rng.range(1.8, 2.5) }),

  act({ fight, me, target, dt }) {
    const { own } = me;
    own.left -= dt;
    const calm = () => Object.assign(own, { doing: "swing", left: fight.rng.range(CHARGE.rest[0], CHARGE.rest[1]) });
    if (!target && own.doing !== "swing") calm();
    if (own.doing === "swing") {
      me.angle += me.spin * SPIN * dt;
      if (!target) return { speed: 470 };
      push(me, angleTo(me, target), 260 * dt);
      if (own.left > 0) return { speed: 470 };
      Object.assign(own, { doing: "aim", left: AIM });
      announce(fight, me, "aim");
    } else if (own.doing === "aim" && target) {
      const goal = angleTo(me, target);
      me.angle = turnTo(me.angle, goal, 14 * dt);
      if (own.left > 0) return { speed: 60 };
      Object.assign(own, { doing: "charge", left: CHARGE.seconds });
      me.angle = goal;
      me.vx = me.vy = 0;
      push(me, goal, CHARGE.speed);
      announce(fight, me, "charge", true);
    } else if (own.left <= 0) {
      calm();
      return { speed: 470 };
    }
    return own.doing === "charge" ? { speed: CHARGE.speed, grip: 20 } : { speed: 60 };
  },

  // A charge ends at the wall.
  bounced(me, fight) {
    if (me.own.doing === "charge") Object.assign(me.own, { doing: "swing", left: fight.rng.range(CHARGE.rest[0], CHARGE.rest[1]) });
  },

  blades: (me) => [{
    from: along(me, me.angle, RADIUS), to: along(me, me.angle, REACH), radius: 6,
    ...(me.own.doing === "charge" ? { damage: 17, push: 900 } : { damage: 9, push: 480 }),
  }],

  view({ layer, shine, lights, picture }) {
    const blade = picture(2 * REACH + 30, 100, (pen) => {
      const edge: [number, number][] = [[98, -19], [REACH - 34, -13], [REACH + 8, 0], [REACH - 34, 13], [98, 19]];
      plate(pen, edge, shades(pen, -19, 19, ["#ffffff", "#b4bac5", "#5a5f6b", "#e6e9ef"]));
      pen.strokeStyle = css(COLOR);
      pen.lineWidth = 4;
      pen.stroke();
      bar(pen, 106, -2, REACH - 156, 4, "rgba(10,11,13,.6)", 2);
      bar(pen, 60, -9, 40, 18, gunmetal(pen, -9, 9));
      bar(pen, 88, -42, 15, 84, shades(pen, -42, 42, [css(COLOR), "#5a3d08"]), 7);
    });
    layer.addChild(blade);
    return (me) => {
      blade.position.set(me.x, me.y);
      blade.rotation = me.angle;
      const hot = me.own.doing !== "swing";
      const middle = along(me, me.angle, 185);
      lights.add({ ...middle, size: hot ? 170 : 90, stretch: 2.6, angle: me.angle, color: COLOR, alpha: hot ? 0.6 : 0.22 });
      if (me.own.doing === "swing") sweep(shine, me, me.angle, me.spin * 0.7, 185, REACH - RADIUS - 20, COLOR);
      if (me.own.doing !== "charge") return;
      for (const [width, alpha] of [[150, 0.12], [80, 0.2], [26, 0.4]]) {
        const tail = along(me, me.angle, -420);
        shine.moveTo(tail.x, tail.y).lineTo(me.x, me.y).stroke({ color: COLOR, width, alpha });
      }
    };
  },

  sounds: { aim: { preset: "pump", gain: 0.45 }, charge: { preset: "whoosh", gain: 0.95 } },
});

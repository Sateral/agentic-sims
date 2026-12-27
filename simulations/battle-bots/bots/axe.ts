import { along, angleTo, push } from "../arena";
import { announce } from "../fight";
import { defineBot } from "./bot";
import { block, css, disc, IRON, polygon, solid, STEEL } from "../paint";
import { sweep } from "../sweep";

const COLOR = 0xff4a3a;
const REACH = 165;
const WHIRL = { reach: 235, spin: 17, seconds: 1.5, rest: [3, 4] };
const SPIN = 6.5;
/** Half the length of a double axe head, across the handle. */
const HEAD = 62;

interface Own {
  reach: number;
  /** Seconds left of the whirl, or 0. */
  whirl: number;
  /** Seconds until the next one. */
  rest: number;
}

/** Two axes on poles, always turning. Now and then they swing out and whirl. */
export const axe = defineBot<Own>({
  id: "axe",
  name: "Axe",
  color: COLOR,
  speed: 470,
  duel: 1.4,
  start: (rng) => ({ reach: REACH, whirl: 0, rest: rng.range(2.4, 3.1) }),

  act({ fight, me, target, dt }) {
    const { own } = me;
    if (own.whirl > 0) {
      own.whirl -= dt;
      if (own.whirl <= 0) Object.assign(own, { whirl: 0, rest: fight.rng.range(WHIRL.rest[0], WHIRL.rest[1]) });
    } else if (target && (own.rest -= dt) <= 0) {
      own.whirl = WHIRL.seconds;
      announce(fight, me, "whirl", true);
    }
    const wild = own.whirl > 0;
    own.reach += ((wild ? WHIRL.reach : REACH) - own.reach) * 8 * dt;
    me.angle += me.spin * (wild ? WHIRL.spin : SPIN) * dt;
    if (target) push(me, angleTo(me, target), 420 * dt);
    return { speed: wild ? 700 : 470 };
  },

  blades: (me) =>
    [0, Math.PI].map((side) => {
      const head = along(me, me.angle + side, me.own.reach);
      return { from: head, to: head, radius: 42, damage: 9, push: 520 };
    }),

  view({ layer, shine, picture }) {
    const poles = picture(2 * WHIRL.reach, 40, (pen) => block(pen, -WHIRL.reach, -8, 2 * WHIRL.reach, 16, IRON, { corner: 0, lit: 0.35 }));
    const heads = [0, 1].map(() =>
      picture(170, 220, (pen) => {
        for (const side of [1, -1]) {
          pen.save();
          pen.scale(1, side);
          const blade = new Path2D("M -15 6 L -20 26 Q -44 38 -62 58 Q -36 88 0 90 Q 36 88 62 58 Q 44 38 20 26 L 15 6 Z");
          // The sharpened edge, in the colour of the bot.
          const edge = new Path2D("M -70 52 Q -34 72 0 73 Q 34 72 70 52 L 70 100 L -70 100 Z");
          solid(pen, blade, STEEL, { shade: polygon([0, 0], [90, 0], [90, 100], [0, 100]) });
          solid(pen, blade, { ...STEEL, base: "transparent", light: css(COLOR) }, { light: edge, ink: 0 });
          pen.restore();
        }
        block(pen, -24, -17, 48, 34, IRON);
        solid(pen, disc(0, 0, 7), { ...STEEL, base: css(COLOR) }, { ink: 0 });
      }),
    );
    layer.addChild(poles, ...heads);
    return (me) => {
      poles.position.set(me.x, me.y);
      poles.rotation = me.angle;
      poles.scale.x = (me.own.reach + 14) / WHIRL.reach;
      const length = me.own.whirl > 0 ? 1.9 : 0.8;
      heads.forEach((head, i) => {
        const angle = me.angle + i * Math.PI;
        const at = along(me, angle, me.own.reach);
        head.position.set(at.x, at.y);
        head.rotation = angle;
        // The faster it turns, the longer the light it leaves behind.
        sweep(shine, me, angle, me.spin * length, me.own.reach, 2 * HEAD, COLOR);
      });
    };
  },

  sounds: { whirl: () => [0, 0.35, 0.7].map((delay) => ({ preset: "whoosh", gain: 0.7, delay })) },
});

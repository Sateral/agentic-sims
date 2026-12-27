import { maths, scatter } from "@reels/core";
import { clamp, easeOut, ramp, smooth, type Shape } from "@reels/drawing";
import { angleTo, ARENA, distance, push, type Point } from "../arena";
import { standing, strike } from "../fight";
import { block, INK, IRON, RED, STEEL } from "../paint";
import { defineSurprise, due, tell } from "./surprise";

const COLOR = 0xc08bff;
/** Seconds at which it hangs still, is switched on, turns round and pushes, and is pulled up again. */
const DOWN = 0.8;
const ON = 1.3;
const FLIP = 3.1;
const UP = 3.5;
const GONE = 4.2;
/** Pull on bots and on bullets, in pixels per second squared, and how much it slows them so that they do not circle it. */
const PULL = { bots: 6500, bullets: 9000, drag: 3.2 };
const BLAST = { share: 0.06, push: 2300 };
/** The size of the horseshoe: half its width to the middle of the steel, half the steel, and the length of its legs. */
const SHOE = { bend: 112, steel: 46, legs: 150 };
/** Its poles hang at this height. Everybody ends up a little below. */
const POLES = 800;
const BELOW = 170;

interface Own {
  x: number;
}

const heap = (own: Own): Point => ({ x: own.x, y: POLES + BELOW });

/** A giant magnet comes down on a chain. The bots are made of steel. */
export const magnet = defineSurprise<Own>({
  id: "magnet",
  name: "A giant magnet",
  news: "Magnet???",
  color: COLOR,
  seconds: GONE,

  start: ({ rng }) => ({ x: rng.range(ARENA.left + 280, ARENA.right - 280) }),

  act({ fight, visit, dt }) {
    const { time, own } = visit;
    const middle = heap(own);
    if (due(time, dt, 0)) tell(fight, visit, "lower", middle);
    if (due(time, dt, ON)) tell(fight, visit, "on", middle, { ring: 420, shake: 10 });
    if (time >= ON && time < FLIP && !fight.winner) {
      for (const bot of standing(fight)) {
        // Weaker right at the poles, or they would shake.
        push(bot, angleTo(bot, middle), PULL.bots * clamp(distance(bot, middle) / 160) * dt);
        bot.vx *= 1 - PULL.drag * dt;
        bot.vy *= 1 - PULL.drag * dt;
      }
      for (const bullet of fight.bullets) push(bullet, angleTo(bullet, middle), PULL.bullets * dt);
    }
    if (!due(time, dt, FLIP)) return;
    tell(fight, visit, "flip", middle, { ring: 760, sparks: 80, shake: 26 });
    for (const bot of standing(fight)) {
      const angle = distance(bot, middle) > 1 ? angleTo(middle, bot) : fight.rng.range(0, 2 * Math.PI);
      const shove = BLAST.push * (1 - 0.6 * clamp(distance(bot, middle) / 800));
      strike(fight, visit, bot, { x: bot.x, y: bot.y, damage: fight.health * BLAST.share, push: shove, angle });
    }
  },

  spotlight: ({ time }) => 0.8 * ramp(time, DOWN, ON) * (1 - ramp(time, ON + 0.2, ON + 0.7)),

  view({ pixi, layer, shine, lights, picture }) {
    const chain: Shape = new pixi.Graphics();
    const shoe = picture(2 * (SHOE.bend + SHOE.steel) + 40, 2 * (SHOE.bend + SHOE.steel + SHOE.legs), paintShoe);
    layer.addChild(chain, shoe);
    const [top, tips] = [-(SHOE.bend + SHOE.steel), SHOE.legs];

    return ({ time, own }, fight) => {
      // It drops, sways a little, and is pulled up in the end.
      const away = 1 - easeOut(time / DOWN) + smooth((time - UP) / (GONE - UP));
      const on = time >= ON && time < FLIP;
      const sway = 26 * maths.exp(-1.6 * time) * maths.sin(time * 7) + (on ? 4 * maths.sin(time * 83) : 0);
      const x = own.x + sway;
      const y = POLES - SHOE.legs - away * 1000;
      shoe.position.set(x, y);
      chain.clear();
      for (let link = y + top - 24; link > -40; link -= 46) {
        chain.roundRect(x - 14, link - 32, 28, 50, 14).stroke({ color: 0x7d8798, width: 10 });
        chain.roundRect(x - 5, link - 52, 10, 36, 5).fill(0xb9c1ce);
      }

      const poles = [-1, 1].map((side) => ({ x: x + side * SHOE.bend, y: y + tips }));
      const warm = ramp(time, DOWN, ON) * (1 - ramp(time, FLIP, FLIP + 0.3));
      for (const pole of poles) lights.add({ ...pole, size: 300 * warm, color: COLOR, alpha: 0.6 * warm });
      if (warm > 0) {
        // Sparks jump from pole to pole, a new one every few pictures.
        const now = Math.floor(time * 22);
        for (let k = 0; k < 2; k++) {
          const points = Array.from({ length: 10 }, (_, i) => {
            const t = i / 9;
            const wild = i && i < 9 ? (scatter(now * 7 + k * 31 + i, 1) - 0.5) * 80 : 0;
            return { x: poles[0].x + (poles[1].x - poles[0].x) * t, y: poles[0].y + 60 * maths.sin(t * Math.PI) + wild };
          });
          for (const [width, color, alpha] of [[14, COLOR, 0.35], [5, 0xf3eaff, 0.95]]) {
            shine.moveTo(points[0].x, points[0].y);
            for (const p of points) shine.lineTo(p.x, p.y);
            shine.stroke({ width, color, alpha: alpha * warm, join: "round", cap: "round" });
          }
        }
      }
      if (!on) return;
      // Rings close in on the poles, and a line of force holds every bot.
      const middle = heap(own);
      for (let k = 0; k < 2; k++) {
        const t = (time * 1.5 + k / 2) % 1;
        shine.circle(middle.x, middle.y, 620 * (1 - t) + 60).stroke({ color: COLOR, width: 4 + 14 * t, alpha: 0.4 * maths.sin(Math.PI * t) });
      }
      for (const bot of standing(fight)) {
        const pole = poles[bot.x < x ? 0 : 1];
        const bend = { x: bot.x, y: (pole.y + bot.y) / 2 + 60 };
        for (const [width, alpha] of [[18, 0.14], [6, 0.6]]) {
          shine.moveTo(pole.x, pole.y).quadraticCurveTo(bend.x, bend.y, bot.x, bot.y).stroke({ color: COLOR, width, alpha, cap: "round" });
        }
      }
    };
  },

  sounds: {
    lower: () => [0, 1, 2, 3, 4, 5].map((i) => ({ preset: "wood", note: 70 - i, gain: 0.45, delay: i * 0.13 })),
    on: () => [{ preset: "pump", gain: 0.7 }, { preset: "charge", note: 38, seconds: FLIP - ON, gain: 0.55 }, { preset: "slide", note: 48, seconds: FLIP - ON, gain: 0.3 }],
    flip: () => [{ hush: 0.4 }, { preset: "boom", gain: 0.9 }, { preset: "laser", note: 34, seconds: 0.4, gain: 0.5 }, { preset: "boing", gain: 0.6, delay: 0.1 }],
  },
});

/** A red horseshoe that opens downwards, with steel poles. The middle of its bend is the middle of the picture. */
function paintShoe(pen: CanvasRenderingContext2D): void {
  const { bend, steel, legs } = SHOE;
  /** One line along the shoe. `aside` moves it from the middle of the steel, to the outer edge or the inner one. */
  const along = (aside: number, width: number, color: string) => {
    const radius = bend + aside;
    pen.beginPath();
    pen.moveTo(-radius, legs);
    pen.lineTo(-radius, 0);
    pen.arc(0, 0, radius, Math.PI, 2 * Math.PI);
    pen.lineTo(radius, legs);
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.stroke();
  };
  block(pen, -30, -bend - steel - 24, 60, 44, IRON);
  along(0, 2 * steel + 14, INK);
  along(0, 2 * steel, RED.base);
  along(-steel * 0.68, steel * 0.64, RED.shade);
  // One clean streak of light on the bend.
  pen.beginPath();
  pen.arc(0, 0, bend + steel * 0.5, Math.PI * 1.1, Math.PI * 1.5);
  pen.strokeStyle = RED.light;
  pen.lineWidth = 15;
  pen.lineCap = "round";
  pen.stroke();
  pen.lineCap = "butt";
  for (const side of [-1, 1]) block(pen, side * bend - steel, legs - 60, 2 * steel, 60, STEEL, { corner: 2, ink: 7, lit: 0, dark: 0.3 });
}

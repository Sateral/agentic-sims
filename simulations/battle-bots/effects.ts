import { maths, type Rng, type SimEvent } from "@reels/core";
import { CHALK, clamp, easeOut, label, mix, type Label, type Layer, type Lights, type Pixi, type Shape } from "@reels/drawing";

interface Spark { x: number; y: number; vx: number; vy: number; left: number; life: number; width: number; color: number }
interface Shard { x: number; y: number; vx: number; vy: number; left: number; size: number; angle: number; turn: number; color: number }
interface Wave { x: number; y: number; age: number; size: number; color: number }
interface Star { x: number; y: number; age: number; size: number; angle: number; color: number }
interface Puff { x: number; y: number; vx: number; vy: number; age: number; size: number; color: number }
interface Pop { x: number; y: number; age: number; size: number; text: Label }

const WAVE_SECONDS = 0.36;
const STAR_SECONDS = 0.13;
const PUFF_SECONDS = 0.75;
const POP_SECONDS = 0.7;
const SPARK_COLOR = 0xffe0a8;
const SCRAP = 0x5b606b;
/** What a colour is mixed with for its shade. */
const DARK = 0x07080b;

/** Smoke of a knockout, in shade and base, like the metal. */
const SMOKE = [0x3a4150, 0x596274];

/** Everything that flies off when something is hit: a flat star, sparks, waves, scrap metal, smoke and the damage as a number. */
export function makeEffects(pixi: Pixi, below: Layer, above: Layer, rng: Rng) {
  const scrap: Shape = new pixi.Graphics();
  below.addChild(scrap);
  const light: Shape = new pixi.Graphics();
  light.blendMode = "add";
  const numbers = new pixi.Container();
  const flat: Shape = new pixi.Graphics();
  above.addChild(flat, light, numbers);
  let sparks: Spark[] = [];
  let shards: Shard[] = [];
  let waves: Wave[] = [];
  let stars: Star[] = [];
  let puffs: Puff[] = [];
  let pops: Pop[] = [];
  let shake = 0;

  const fling = (speed: number) => {
    const angle = rng.range(0, 2 * Math.PI);
    return { vx: maths.cos(angle) * speed, vy: maths.sin(angle) * speed };
  };
  const spray = (x: number, y: number, color: number, count: number, speed: number, seconds = 0.4) => {
    for (let i = 0; i < count; i++) {
      const life = seconds * rng.range(0.5, 1.3);
      sparks.push({ x, y, ...fling(speed * rng.range(0.2, 1)), left: life, life, width: rng.range(3, 7), color: rng.next() < 0.35 ? CHALK : color });
    }
  };
  const pop = (x: number, y: number, words: string, color: number, size: number) => {
    const text = label(pixi, words, 64, color);
    text.style.stroke = { color: 0x08090a, width: 12, join: "round" };
    text.anchor.set(0.5);
    numbers.addChild(text);
    pops.push({ x, y, age: 0, size, text });
  };
  const wave = (x: number, y: number, size: number, color: number) => waves.push({ x, y, age: 0, size, color });
  const star = (x: number, y: number, size: number, color: number) => stars.push({ x, y, age: 0, size, angle: rng.range(0, 6), color });

  return {
    /** Any event may ask for a `ring`, `sparks` and a `shake` of its own; see `Impact` in `surprises/surprise.ts`. */
    react({ type, data = {} }: SimEvent): void {
      const [x, y, color] = [Number(data.x), Number(data.y), Number(data.color)];
      if (data.ring) wave(x, y, Number(data.ring), color);
      if (data.sparks) spray(x, y, color, Number(data.sparks), 1300);
      if (data.shake) shake = Math.max(shake, Number(data.shake));
      if (type === "hit") {
        if (data.force === "light") return spray(x, y, color, 5, 600);
        const huge = data.force === "huge";
        spray(x, y, color, 28, 1150);
        star(x, y, huge ? 175 : 115, color);
        shake = Math.max(shake, huge ? 14 : 8);
        pop(x, y - 40, String(Math.round(Number(data.damage))), color, huge ? 1.4 : 1);
      } else if (type === "clash") {
        spray(x, y, SPARK_COLOR, 36, 1300);
        star(x, y, 120, SPARK_COLOR);
        shake = Math.max(shake, 8);
      } else if (type === "mend") {
        pop(x, y - 120, `+${Math.round(Number(data.amount))}`, color, 1.5);
        wave(x, y, 170, color);
      } else if (type === "bump") spray(x, y, SPARK_COLOR, 9, 600);
      else if (type === "miss") spray(x, y, color, 3, 420, 0.25);
      else if (type === "out") {
        spray(x, y, color, 90, 1700, 0.9);
        wave(x, y, 400, color);
        star(x, y, 300, color);
        for (let i = 0; i < 11; i++) puffs.push({ x, y, ...fling(rng.range(120, 620)), age: 0, size: rng.range(46, 92), color: i % 4 ? 0 : color });
        shake = 26;
        for (let i = 0; i < 28; i++) {
          shards.push({
            x, y, ...fling(rng.range(200, 1100)), left: rng.range(0.9, 2), size: rng.range(12, 34), angle: rng.range(0, 6), turn: rng.range(-12, 12),
            color: rng.next() < 0.25 ? color : SCRAP,
          });
        }
      }
    },

    /** Goes on by `dt` seconds and draws. Returns how far the picture is shaken, in pixels. */
    draw(dt: number, lights: Lights): number {
      scrap.clear();
      light.clear();
      flat.clear();
      const fly = (p: Spark | Shard, drag: number) => {
        p.left -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - drag * dt;
        p.vy *= 1 - drag * dt;
      };
      for (const p of shards) {
        fly(p, 1.8);
        p.angle += p.turn * dt;
        const corner = (far: number, way: number) => [p.x + maths.cos(p.angle + way) * far * p.size, p.y + maths.sin(p.angle + way) * far * p.size];
        scrap.poly([corner(1.1, 3.6), corner(0.85, 5.9), corner(0.72, 1)].flat()).fill({ color: p.color, alpha: clamp(p.left * 2) });
      }
      for (const p of sparks) {
        fly(p, 4);
        light.moveTo(p.x, p.y).lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03).stroke({ color: p.color, width: p.width, alpha: clamp((p.left / p.life) * 1.6), cap: "round" });
      }
      for (const w of waves) {
        w.age += dt;
        const t = clamp(w.age / WAVE_SECONDS);
        // It stays solid and gets thinner instead of fading.
        const width = 32 * (1 - t) ** 1.4;
        if (width > 3) flat.circle(w.x, w.y, 20 + w.size * easeOut(t)).stroke({ color: w.color, width });
        lights.add({ x: w.x, y: w.y, size: w.size * 2.2, color: w.color, alpha: 0.35 * (1 - t) ** 2 });
      }
      for (const [layer, up] of [0, 0.24].entries()) {
        for (const p of puffs) {
          const t = clamp(p.age / PUFF_SECONDS);
          const r = p.size * easeOut(p.age * 7) * (1 - t * t);
          if (r > 2) flat.circle(p.x - up * r * 0.5, p.y - up * r, r * (1 - up)).fill(p.color ? mix(p.color, DARK, layer ? 0 : 0.4) : SMOKE[layer]);
        }
      }
      for (const p of puffs) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 4 * dt;
        p.vy *= 1 - 4 * dt;
      }
      for (const s of stars) {
        const t = clamp(s.age / STAR_SECONDS);
        s.age += dt;
        // Long and short points in turn, with a lighter star inside.
        for (const [share, color] of [[1, s.color], [0.46, CHALK]]) {
          const far = s.size * share * (0.65 + 0.35 * easeOut(t * 2)) * (1 - t ** 3);
          const points = Array.from({ length: 16 }, (_, i) => {
            const reach = far * (i % 2 ? 0.42 : i % 4 ? 0.74 : 1);
            const angle = s.angle + (i * Math.PI) / 8;
            return [s.x + maths.cos(angle) * reach, s.y + maths.sin(angle) * reach];
          });
          if (far > 4) flat.poly(points.flat()).fill(color);
        }
      }
      for (const p of pops) {
        p.age += dt;
        const t = clamp(p.age / POP_SECONDS);
        p.text.position.set(p.x, p.y - 80 * easeOut(t));
        p.text.scale.set(p.size * (1 + 0.5 * clamp(1 - p.age / 0.12)));
        p.text.alpha = clamp((1 - t) * 2.5);
        if (t >= 1) p.text.destroy();
      }
      sparks = sparks.filter((p) => p.left > 0);
      shards = shards.filter((p) => p.left > 0);
      waves = waves.filter((w) => w.age < WAVE_SECONDS);
      stars = stars.filter((s) => s.age < STAR_SECONDS);
      puffs = puffs.filter((p) => p.age < PUFF_SECONDS);
      pops = pops.filter((p) => p.age < POP_SECONDS);
      shake *= 0.9;
      return shake;
    },
  };
}

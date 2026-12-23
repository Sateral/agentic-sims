import { driftingColor, type SimView, type ViewContext } from "@reels/core";
import { TEETH, type Post } from "./course";
import { FIRST_NOTE, type Params, type State } from "./logic";

const MARBLES = [
  { name: "Red", color: 0xe8413c },
  { name: "Blue", color: 0x2f7de0 },
  { name: "Yellow", color: 0xf7b012 },
  { name: "Green", color: 0x1fa463 },
];
const WHITE = 0xffffff;
const DARK = 0x221c2b;
const GREY = 0xb9b4bd;
const FONT = "Bricolage Grotesque, Arial, sans-serif";
/** Frames of tail behind each marble. */
const TAIL = 26;
const TOOTH = 90;

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  at: number;
}

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Text } = pixi;

  const background = new Graphics().rect(0, 0, width, height).fill({ color: WHITE });
  const postsGfx = new Graphics();
  const tailGfx = new Graphics();
  const marblesGfx = new Graphics();
  const teeth = new Graphics();
  const shardsGfx = new Graphics();
  const finale = new Graphics();
  const headline = new Text({ text: hook, style: { fontFamily: FONT, fontWeight: "800", fontSize: 104, fill: WHITE } });
  headline.anchor.set(0.5);
  headline.position.set(width / 2, 205);
  const fit = () => Math.min(1, (width - 96) / (headline.width / headline.scale.x));
  headline.scale.set(fit());
  stage.addChild(background, postsGfx, tailGfx, marblesGfx, shardsGfx, teeth, finale, headline);

  const count = Math.ceil(width / TOOTH);
  /** Teeth keep the colour of whatever they caught. */
  const stains: number[] = [];
  const tails: { x: number; y: number }[][] = [];
  const outTime: number[] = [];
  let shards: Shard[] = [];
  let biteAt = -10;

  const drawMarble = (g: typeof marblesGfx, x: number, y: number, r: number, color: number, rim: number) => {
    g.circle(x, y, r).fill({ color: rim });
    g.circle(x, y, r * 0.84).fill({ color });
    g.circle(x - r * 0.28, y - r * 0.3, r * 0.22).fill({ color: mix(color, WHITE, 0.75) });
  };

  return {
    update(s, f) {
      background.tint = mix(driftingColor(params.color, f.time), WHITE, 0.84);

      for (const ev of f.events) {
        if (ev.type === "out") {
          const i = Number(ev.data?.marble);
          const x = Number(ev.data?.x);
          outTime[i] = biteAt = f.time;
          stains[Math.min(count - 1, Math.floor(x / TOOTH))] = MARBLES[i].color;
          for (let k = 0; k < 34; k++) {
            const angle = rng.range(0, Math.PI * 2);
            const speed = rng.range(150, 950);
            shards.push({ x, y: TEETH + 10, vx: Math.cos(angle) * speed, vy: Math.abs(Math.sin(angle)) * speed * 0.8 - 150, size: rng.range(6, 19), color: MARBLES[i].color, at: f.time });
          }
        } else if (ev.type === "win") {
          headline.text = `${MARBLES[s.winner].name} wins!`;
        }
      }

      const won = s.wonAt < 0 ? 0 : f.time - s.wonAt;
      const bite = clamp(1 - (f.time - biteAt) / 0.3);
      const shake = bite * bite * 14;
      stage.position.set(Math.sin(f.time * 95) * shake, Math.cos(f.time * 80) * shake);

      postsGfx.clear();
      const drawPost = (post: Post, since: number) => {
        const y = post.y - s.scroll;
        if (y < TEETH - 120 || y > height + 60) return;
        const color = MARBLES[post.marble].color;
        if (since < 0) {
          postsGfx.circle(post.x, y, post.radius).fill({ color: mix(color, WHITE, 0.25) });
          postsGfx.circle(post.x, y, post.radius * 0.55).fill({ color: mix(color, WHITE, 0.6) });
        } else if (since < 0.4) {
          const t = since / 0.4;
          postsGfx.circle(post.x, y, post.radius * (1 + 1.1 * easeOut(t))).stroke({ width: 12 * (1 - t) + 0.5, color, alpha: 1 - t });
          if (since < 0.15) postsGfx.circle(post.x, y, post.radius * (1.15 - since * 5)).fill({ color });
        }
      };
      s.posts.forEach((row, i) =>
        row.forEach((post, k) => drawPost(post, k < s.marbles[i].hits ? s.time - FIRST_NOTE - post.hitAt : -1)),
      );
      for (const post of s.leftovers) {
        const gone = outTime[post.marble];
        if (gone === undefined) drawPost(post, -1);
        else {
          const t = (f.time - gone) / 0.5;
          const y = post.y - s.scroll;
          if (t < 1 && y < height + 60) postsGfx.circle(post.x, y, post.radius * (1 - t * t)).fill({ color: GREY });
        }
      }

      tailGfx.clear();
      marblesGfx.clear();
      s.marbles.forEach((m, i) => {
        if (m.out || s.wonAt >= 0) return;
        const color = MARBLES[i].color;
        const tail = (tails[i] ??= []);
        tail.push({ x: m.x, y: m.y });
        if (tail.length > TAIL) tail.shift();
        for (let k = 1; k < tail.length; k++) {
          const t = k / tail.length;
          tailGfx
            .moveTo(tail[k - 1].x, tail[k - 1].y - s.scroll)
            .lineTo(tail[k].x, tail[k].y - s.scroll)
            .stroke({ width: 1.7 * s.size * t, color: mix(background.tint as number, color, 0.6 * t), cap: "round" });
        }
        drawMarble(marblesGfx, m.x, m.y - s.scroll, s.size, color, DARK);
      });

      shardsGfx.clear();
      shards = shards.filter((p) => f.time - p.at < 1.1);
      for (const p of shards) {
        const t = f.time - p.at;
        shardsGfx.circle(p.x + p.vx * t, p.y + p.vy * t + 900 * t * t, p.size * (1 - t / 1.1)).fill({ color: p.color });
      }

      // Jaws: a dark block with a ragged edge that snaps shut on a catch.
      teeth.clear();
      const base = TEETH - 85 + 34 * bite;
      teeth.rect(-40, -60, width + 80, base + 60).fill({ color: DARK });
      for (let k = 0; k < count; k++) {
        const x = k * TOOTH;
        const tip = TEETH + 34 * bite + 7 * Math.sin(f.time * 5 + k * 1.9);
        teeth.poly([x, base - 1, x + TOOTH, base - 1, x + TOOTH / 2, tip]).fill({ color: stains[k] ?? DARK });
      }

      finale.clear();
      if (s.wonAt >= 0) {
        // The winner's colour floods the screen from where it landed.
        const { color } = MARBLES[s.winner];
        const m = s.marbles[s.winner];
        const y = m.y - s.scroll;
        const move = easeOut(won / 0.7);
        finale.circle(m.x, Math.min(y, height), 2300 * clamp(won / 0.5) ** 2).fill({ color });
        const cx = m.x + (width / 2 - m.x) * move;
        const cy = y + (920 + Math.sin(won * 5) * 18 - y) * move;
        drawMarble(finale, cx, cy, s.size * (1 + 7 * move), mix(color, WHITE, 0.12), WHITE);
        // The name appears once the colour has covered the teeth.
        const pop = 1 - easeOut((won - 0.4) / 0.35);
        headline.alpha = won < 0.4 ? 0 : 1;
        headline.scale.set(fit() * (1 + 0.3 * pop));
        headline.y = 440;
      }
    },
  };
}

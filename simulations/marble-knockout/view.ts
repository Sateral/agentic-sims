import { CHALK, DIM, driftingColor, type SimView, type ViewContext } from "@reels/core";
import { RADIUS, TEETH } from "./course";
import { drawFace, type Mood } from "./face";
import type { Marble, Params, State } from "./logic";
import { DEPTH, HALF, LID, type Floor } from "./seats";

/** The colours for a dark background are lighter, as deep ones vanish on it. */
export const MARBLES = [
  { name: "Red", bright: 0xe8413c, dark: 0xff6f4e, plum: 0xff5d5d },
  { name: "Blue", bright: 0x2f7de0, dark: 0x62b6fa, plum: 0x4cc3ff },
  { name: "Yellow", bright: 0xf7b012, dark: 0xffcf5a, plum: 0xffcb3d },
  { name: "Green", bright: 0x1fa463, dark: 0x3fcfa4, plum: 0x4fe09a },
];
const WHITE = 0xffffff;
const DARK = 0x221c2b;
const BONE = 0xa9aaae;

interface Theme {
  back(start: number, time: number): number;
  ink: number;
  jaw: number;
  teeth: number;
  /** Ring around a marble. Marbles with a face have a darker edge of their own colour instead. */
  rim: number | null;
  /** A post that nothing has hit, the floors, and the bright edge on top of them. */
  post(back: number): number;
  floor(back: number): number;
  edge(back: number): number;
  /** Posts keep the colour of the marble that hit them last, mixed towards `rest`. Null: they only light up for a moment. */
  rest: "back" | "white" | null;
  /** The winner's colour fills the whole screen, so on a dark one it is toned down by this much. */
  flood: number;
}

const THEMES: Record<Params["look"], Theme> = {
  plum: {
    back: () => 0x2a1838,
    ink: CHALK,
    jaw: 0x170b21,
    teeth: 0xffe3d6,
    rim: null,
    post: () => 0x5b3a78,
    floor: () => 0x8d4fa8,
    edge: () => 0xd48be8,
    rest: null,
    flood: 0.4,
  },
  dark: {
    back: (start, time) => driftingColor(start, time, "dark"),
    ink: CHALK,
    jaw: 0x08090a,
    teeth: BONE,
    rim: CHALK,
    post: (back) => mix(back, CHALK, 0.2),
    floor: (back) => mix(back, CHALK, 0.3),
    edge: (back) => mix(back, CHALK, 0.62),
    rest: "back",
    flood: 1 - DIM,
  },
  bright: {
    back: (start, time) => mix(driftingColor(start, time), WHITE, 0.84),
    ink: WHITE,
    jaw: DARK,
    teeth: DARK,
    rim: DARK,
    post: (back) => mix(back, DARK, 0.3),
    floor: (back) => mix(back, DARK, 0.55),
    edge: (back) => mix(back, DARK, 0.9),
    rest: "white",
    flood: 0,
  },
};
const FONT = "Bricolage Grotesque, Arial, sans-serif";
/** Frames of tail behind each marble. */
const TAIL = 26;
const TOOTH = 90;
/** Marbles with a face are drawn a little bigger, or it would be hard to see. */
const FACE = 1.12;
/** Distance from the teeth at which a marble starts to look afraid. */
const SCARY = 330;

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
  const theme = THEMES[params.look];
  const colors = MARBLES.map((m) => m[params.look]);

  const background = new Graphics().rect(-40, -40, width + 80, height + 80).fill({ color: WHITE });
  const postsGfx = new Graphics();
  const floorsGfx = new Graphics();
  const tailGfx = new Graphics();
  const marblesGfx = new Graphics();
  const teeth = new Graphics();
  const shardsGfx = new Graphics();
  const finale = new Graphics();
  const headline = new Text({ text: hook, style: { fontFamily: FONT, fontWeight: "800", fontSize: 104, fill: theme.ink } });
  headline.anchor.set(0.5);
  headline.position.set(width / 2, 205);
  const fit = () => Math.min(1, (width - 96) / (headline.width / headline.scale.x));
  headline.scale.set(fit());
  const say = (text: string) => {
    if (headline.text === text) return;
    headline.text = text;
    headline.scale.set(fit());
  };
  stage.addChild(background, postsGfx, floorsGfx, tailGfx, marblesGfx, shardsGfx, teeth, finale, headline);

  const count = Math.ceil(width / TOOTH);
  /** Teeth keep the colour of whatever they caught. */
  const stains: number[] = [];
  const tails: { x: number; y: number }[][] = [];
  /** Last hit on each post: when, and by which marble. */
  const hits = new Map<number, { at: number; color: number }>();
  const moods: Mood[] = MARBLES.map(() => ({ x: 0, y: 0, fear: 0 }));
  let shards: Shard[] = [];
  let biteAt = -10;

  /** A marble with a ring and a highlight or, in a look without rings, a face. */
  const drawMarble = (g: typeof marblesGfx, x: number, y: number, r: number, color: number, rim: number | null, mood: Mood) => {
    if (rim === null) {
      const size = r * FACE;
      g.circle(x, y, size).fill({ color: mix(color, 0x000000, 0.35) });
      g.circle(x, y, size * 0.9).fill({ color });
      return drawFace(g, x, y, size, mood);
    }
    g.circle(x, y, r).fill({ color: rim });
    g.circle(x, y, r * 0.84).fill({ color });
    g.circle(x - r * 0.28, y - r * 0.3, r * 0.22).fill({ color: mix(color, WHITE, 0.75) });
  };

  /** Looks where it is going, and up at the teeth when they are close. In a seat it has nothing to fear. */
  const feel = (mood: Mood, m: Marble, y: number) => {
    const fear = m.seated ? 0 : clamp(1 - (y - TEETH) / SCARY);
    const speed = Math.max(250, Math.hypot(m.vx, m.vy));
    // Every bounce turns the marble around at once; eyes that did the same would flicker.
    const EASE = 0.12;
    mood.fear += (fear - mood.fear) * EASE;
    mood.x += ((m.vx / speed) * (1 - fear) - mood.x) * EASE;
    mood.y += ((m.vy / speed) * (1 - fear) - fear - mood.y) * EASE;
  };

  /** A rocking floor: solid between the seats, a lid in the marble's colour over a taken seat, light in a free one. */
  const drawFloor = (floor: Floor, scroll: number, time: number, back: number) => {
    const [sin, cos] = [Math.sin(floor.angle), Math.cos(floor.angle)];
    const at = (along: number, down: number) => [floor.x + along * cos - down * sin, floor.y - scroll + along * sin + down * cos];
    const box = (left: number, right: number, top: number, bottom: number) =>
      floorsGfx.poly([...at(left, top), ...at(right, top), ...at(right, bottom), ...at(left, bottom)]);
    const solid = theme.floor(back);
    const edge = theme.edge(back);
    const block = (left: number, right: number) => {
      box(left, right, 0, DEPTH + LID).fill({ color: solid });
      box(left, right, 0, LID).fill({ color: edge });
    };
    const opened = floor.openedAt < 0 ? 0 : easeOut((time - floor.openedAt) / 0.25);
    let left = -width;
    for (const { x, taken } of floor.seats) {
      block(left, x - HALF);
      left = x + HALF;
      const free = taken < 0;
      const color = free ? theme.ink : colors[taken];
      if (opened === 0) {
        const glow = free ? 0.2 + 0.1 * Math.sin(time * 6) : 0.3;
        box(x - HALF, x + HALF, LID, DEPTH).fill({ color: mix(back, color, glow) });
      }
      if (opened < 1) {
        // The bottom is two doors that swing down.
        const swing = (opened * Math.PI) / 2;
        for (const side of [-1, 1]) {
          const hinge = at(x + side * HALF, DEPTH + LID / 2);
          const tip = at(x + side * HALF * (1 - Math.cos(swing)), DEPTH + LID / 2 + HALF * Math.sin(swing));
          floorsGfx.moveTo(hinge[0], hinge[1]).lineTo(tip[0], tip[1]).stroke({ width: LID, color });
        }
        if (!free) box(x - HALF, x + HALF, 0, LID).fill({ color, alpha: 1 - opened });
      }
      for (const side of [-1, 1]) box(x + side * HALF - 4, x + side * HALF + 4, 0, DEPTH + LID).fill({ color });
    }
    block(left, width);
  };

  return {
    update(s, f) {
      background.tint = theme.back(params.color, f.time);

      for (const ev of f.events) {
        if (ev.type === "out") {
          const i = Number(ev.data?.marble);
          const x = Number(ev.data?.x);
          biteAt = f.time;
          if (s.floors.length > 0) say(`${MARBLES[i].name} is out!`);
          const tooth = Math.min(count - 1, Math.floor(x / TOOTH));
          const free = [tooth, tooth + 1, tooth - 1, tooth + 2, tooth - 2].find((k) => k >= 0 && k < count && stains[k] === undefined);
          if (free !== undefined) stains[free] = colors[i];
          for (let k = 0; k < 34; k++) {
            const angle = rng.range(0, Math.PI * 2);
            const speed = rng.range(150, 950);
            shards.push({ x, y: TEETH + 10, vx: Math.cos(angle) * speed, vy: Math.abs(Math.sin(angle)) * speed * 0.8 - 150, size: rng.range(6, 19), color: colors[i], at: f.time });
          }
        } else if (ev.type === "note") {
          hits.set(Number(ev.data?.post), { at: f.time, color: colors[Number(ev.data?.marble)] });
        } else if (ev.type === "win") {
          headline.text = `${MARBLES[s.winner].name} wins!`;
        }
      }

      const won = s.wonAt < 0 ? 0 : f.time - s.wonAt;
      const bite = clamp(1 - (f.time - biteAt) / 0.3);
      const shake = bite * bite * 14;
      stage.position.set(Math.sin(f.time * 95) * shake, Math.cos(f.time * 80) * shake);

      postsGfx.clear();
      const back = background.tint as number;
      s.posts.forEach((post, i) => {
        const y = post.y - s.scroll;
        if (y < TEETH - 140 || y > height + 60) return;
        const hit = hits.get(i);
        const heat = hit ? clamp(1 - (f.time - hit.at) / 0.4) : 0;
        const r = post.radius * (1 + 0.12 * heat);
        const idle = theme.post(back);
        if (heat > 0) {
          postsGfx.circle(post.x, y, post.radius + 34 * easeOut(1 - heat)).stroke({ width: 11 * heat + 0.5, color: hit!.color, alpha: heat });
        }
        if (theme.rest === null) {
          const color = hit ? mix(idle, hit.color, heat) : idle;
          postsGfx.circle(post.x, y + 7, r).fill({ color: mix(back, 0x000000, 0.45) });
          postsGfx.circle(post.x, y, r).fill({ color });
          postsGfx.circle(post.x, y - r * 0.12, r * 0.62).fill({ color: mix(color, WHITE, 0.14) });
          return;
        }
        const color = hit?.color ?? idle;
        const rest = theme.rest === "back" ? back : WHITE;
        postsGfx.circle(post.x, y, r).fill({ color: mix(color, rest, hit ? 0.3 * (1 - heat) : 0) });
        postsGfx.circle(post.x, y, r * 0.55).fill({ color: mix(color, rest, theme.rest === "back" ? 0.5 : 0.55) });
      });

      floorsGfx.clear();
      for (const floor of s.floors) {
        const y = floor.y - s.scroll;
        if (y > 0 && y < height + 200) drawFloor(floor, s.scroll, f.time, back);
      }
      const floor = s.floors.find((o) => o.openedAt < 0);
      if (floor && floor.reachedAt >= 0) {
        const loose = s.marbles.filter((m) => !m.out && !m.seated).length;
        const free = floor.seats.filter((seat) => seat.taken < 0).length;
        if (loose > free) say(free === 0 ? "No seat left!" : `${loose} marbles, ${free} seat${free > 1 ? "s" : ""}`);
      }

      tailGfx.clear();
      marblesGfx.clear();
      s.marbles.forEach((m, i) => {
        if (m.out || s.wonAt >= 0) return;
        const color = colors[i];
        const tail = (tails[i] ??= []);
        tail.push({ x: m.x, y: m.y });
        if (tail.length > TAIL) tail.shift();
        for (let k = 1; k < tail.length; k++) {
          const t = k / tail.length;
          tailGfx
            .moveTo(tail[k - 1].x, tail[k - 1].y - s.scroll)
            .lineTo(tail[k].x, tail[k].y - s.scroll)
            .stroke({ width: 1.7 * RADIUS * t, color: mix(back, color, 0.6 * t), cap: "round" });
        }
        feel(moods[i], m, m.y - s.scroll);
        drawMarble(marblesGfx, m.x, m.y - s.scroll, RADIUS, color, theme.rim, moods[i]);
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
      teeth.rect(-40, -60, width + 80, base + 60).fill({ color: theme.jaw });
      for (let k = 0; k < count; k++) {
        const x = k * TOOTH;
        const tip = TEETH + 34 * bite + 7 * Math.sin(f.time * 5 + k * 1.9);
        teeth.poly([x, base - 1, x + TOOTH, base - 1, x + TOOTH / 2, tip]).fill({ color: stains[k] ?? theme.teeth });
      }

      finale.clear();
      if (s.wonAt >= 0) {
        // The winner's colour floods the screen from where it landed.
        const color = colors[s.winner];
        const m = s.marbles[s.winner];
        const y = m.y - s.scroll;
        const move = easeOut(won / 0.7);
        finale.circle(m.x, Math.min(y, height), 2300 * clamp(won / 0.5) ** 2).fill({ color: mix(color, 0x000000, theme.flood) });
        const cx = m.x + (width / 2 - m.x) * move;
        const cy = y + (920 + Math.sin(won * 5) * 18 - y) * move;
        drawMarble(finale, cx, cy, RADIUS * (1 + 7 * move), mix(color, WHITE, 0.12), theme.rim === null ? null : theme.ink, { x: 0, y: 0, fear: 0 });
        // The name appears once the colour has covered the teeth.
        const pop = 1 - easeOut((won - 0.4) / 0.35);
        headline.alpha = won < 0.4 ? 0 : 1;
        headline.scale.set(fit() * (1 + 0.3 * pop));
        headline.y = 440;
      }
    },
  };
}

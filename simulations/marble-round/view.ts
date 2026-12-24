import { CHALK, driftingColor, type SimView, type ViewContext } from "@reels/core";
import { along } from "./layout";
import { FIRST_NOTE, type Params, type State } from "./logic";

/** Post colours from the lowest note to the highest, chosen to stand out from each half of the background range. */
const RAMPS = [
  [0x4fdcc0, 0xffd866, 0xfff6dd],
  [0xff7d5e, 0xffc94d, 0xfff3cf],
];
const WHITE = 0xffffff;
const FONT = "Bricolage Grotesque, Arial, sans-serif";
/** Frames of tail behind each marble. */
const TAIL = 34;

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook } = ctx;
  const { Graphics, Text } = pixi;
  const dark = params.look === "dark";
  const ink = dark ? CHALK : WHITE;
  /** How far a post turns white when it is hit. */
  const glow = dark ? 0.4 : 0.75;
  const ramp = RAMPS[params.color < 0.5 ? 0 : 1];

  const background = new Graphics().rect(0, 0, width, height).fill({ color: WHITE });
  const routeGfx = new Graphics();
  stage.addChild(background, routeGfx);
  const ripplesGfx = new Graphics();
  const postsGfx = new Graphics();
  const tailGfx = new Graphics();
  const marblesGfx = new Graphics();
  const headline = new Text({
    text: hook,
    style: { fontFamily: FONT, fontWeight: "800", fontSize: 86, fill: ink },
  });
  headline.anchor.set(0.5);
  headline.position.set(width / 2, 190);
  const fit = () => Math.min(1, (width - 72) / (headline.width / headline.scale.x));
  headline.scale.set(fit());
  stage.addChild(ripplesGfx, postsGfx, tailGfx, marblesGfx, headline);

  const hitAt: number[] = [];
  const tails: { x: number; y: number }[][] = [];
  let ripples: { x: number; y: number; radius: number; color: number; at: number }[] = [];
  let colors: number[] = [];
  let revealedAt = -1;
  /** How much of the route is drawn, in seconds after the first note. */
  let drawnTo = 0;
  let queueFrom = 0;
  let queueMovedAt = 0;

  return {
    update(s, f) {
      if (!colors.length) {
        const pitches = s.posts.map((p) => p.pitch);
        const low = Math.min(...pitches);
        const span = Math.max(1, Math.max(...pitches) - low);
        colors = pitches.map((pitch) => {
          const u = ((pitch - low) / span) * 2;
          return u < 1 ? mix(ramp[0], ramp[1], u) : mix(ramp[1], ramp[2], u - 1);
        });
      }

      const back = driftingColor(params.color, f.time, params.look);
      background.tint = back;

      // The first marble leaves its whole route behind as a faint line.
      const first = s.marbles[0];
      const flying = s.time - FIRST_NOTE;
      if (first.released && first.y < height + 40) {
        for (let k = 0; k < s.arcs.length; k++) {
          const from = Math.max(drawnTo, s.arcs[k].t);
          const to = Math.min(flying, s.arcs[k + 1]?.t ?? Infinity);
          if (to <= from) continue;
          const a = along(s.arcs[k], from);
          const b = along(s.arcs[k], to);
          routeGfx.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 7, color: WHITE, cap: "round" });
        }
        drawnTo = Math.max(drawnTo, flying);
      }
      routeGfx.tint = mix(back, ink, 0.17);

      for (const ev of f.events) {
        if (ev.type !== "note" && ev.type !== "run") continue;
        const i = Number(ev.data?.post);
        const post = s.posts[i];
        hitAt[i] = ev.time;
        ripples.push({ x: post.x, y: post.y, radius: post.radius, color: colors[i], at: ev.time });
      }
      // The last note of the tune lights everything.
      if (f.finished && revealedAt < 0) {
        revealedAt = f.time;
        s.posts.forEach((post, i) => {
          hitAt[i] = f.time;
          ripples.push({ x: post.x, y: post.y, radius: post.radius, color: colors[i], at: f.time });
        });
        if (s.tune.title) headline.text = s.tune.title;
      }
      const pop = revealedAt < 0 ? 0 : 1 - easeOut((f.time - revealedAt) / 0.35);
      headline.scale.set(fit() * (1 + 0.1 * pop));

      ripplesGfx.clear();
      for (const r of ripples) {
        const t = (f.time - r.at) / 0.55;
        ripplesGfx.circle(r.x, r.y, r.radius + 52 * easeOut(t)).stroke({ width: 7 * (1 - clamp(t)) + 0.5, color: r.color, alpha: 0.8 * (1 - clamp(t)) });
      }
      ripples = ripples.filter((r) => f.time - r.at < 0.55);

      postsGfx.clear();
      s.posts.forEach((post, i) => {
        const since = f.time - (hitAt[i] ?? -10);
        const heat = clamp(1 - since / 0.45);
        // Posts are dull until a marble first reaches them, then keep their colour.
        const base = hitAt[i] === undefined ? mix(back, colors[i], 0.42) : colors[i];
        const r = post.radius * (1 + 0.2 * heat * Math.cos(since * 24));
        postsGfx.circle(post.x, post.y + 9, r).fill({ color: mix(back, 0x000000, 0.4) });
        postsGfx.circle(post.x, post.y, r).fill({ color: mix(base, ink, glow * heat) });
        postsGfx.circle(post.x, post.y, r * 0.58).fill({ color: mix(mix(base, 0x000000, 0.13), ink, glow * heat) });
      });

      tailGfx.clear();
      marblesGfx.clear();
      // Marbles still to come queue beside the drop, on the side with more room, and roll up one place each time.
      const side = s.arcs[0].x > width / 2 ? -1 : 1;
      const released = s.marbles.filter((m) => m.released).length;
      if (released !== queueFrom) {
        queueFrom = released;
        queueMovedAt = f.time;
      }
      const roll = released === 0 ? 1 : easeOut((f.time - queueMovedAt) / 0.4);
      s.marbles.forEach((m, i) => {
        const x = m.released ? m.x : m.x + side * (i - released + 1 - roll) * (2 * s.radius + 6);
        const tail = (tails[i] ??= []);
        if (m.released) tail.push({ x: m.x, y: m.y });
        if (tail.length > TAIL) tail.shift();
        tail.forEach((p, k) => {
          if (!k) return;
          const t = k / tail.length;
          tailGfx.moveTo(tail[k - 1].x, tail[k - 1].y).lineTo(p.x, p.y).stroke({ width: 2 * s.radius * t * 0.8, color: mix(back, ink, 0.5 * t), cap: "round" });
        });
        marblesGfx.circle(x, m.y, s.radius).fill({ color: ink });
        marblesGfx.circle(x + s.radius * 0.2, m.y + s.radius * 0.2, s.radius * 0.6).fill({ color: mix(back, ink, 0.84) });
      });
    },
  };
}

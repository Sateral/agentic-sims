import { CREAM, track, type SimView, type ViewContext } from "@reels/core";
import { ALGORITHMS, type AlgorithmId } from "./battle";
import { FREE } from "./board";
import { bar, HOLD, INTRO, isFinished, standing, type Params, type State } from "./logic";
import { makePaw, PEEK } from "./paw";

/** Each algorithm keeps its colour and character across videos. */
export const LOOKS: Record<AlgorithmId, { color: number; style: string; darkText?: boolean }> = {
  bfs: { color: 0x1f9e8f, style: "Spreads evenly" },
  dfs: { color: 0xe4572e, style: "Snakes around" },
  random: { color: 0x7a4e9f, style: "Just guesses" },
  hunter: { color: 0xf2b33d, style: "Invades leaders", darkText: true },
  spiral: { color: 0xe58fb0, style: "Keeps turning" },
  rim: { color: 0x36495a, style: "Loves the edge" },
};
const INK = 0x2a2522;
const WHITE = 0xffffff;
const THEMES = {
  bright: { paper: 0xf6f0e4, empty: 0xe6ddcc, ink: INK, disc: WHITE, spot: WHITE, spotEdge: INK },
  dark: { paper: 0x161210, empty: 0x2c2622, ink: CREAM, disc: 0x161210, spot: CREAM, spotEdge: 0x161210 },
};
/** Stand-ins for colours that are too deep to see on a dark background. */
const LIGHTER: Partial<Record<AlgorithmId, number>> = { random: 0x9a6fc6, rim: 0xb5cbe0 };
const FONT = "Bricolage Grotesque, Arial, sans-serif";
const MARGIN = 36;
/** The circle ends above y = 1590; Shorts and TikTok cover the area below with their own buttons. */
const CENTER_Y = 1076;
const RADIUS = 504;
/** Space between tiles. */
const GAP = 2.5;
/** How close to the bar, as a share of the circle, a fighter counts as in danger. */
const DANGER = 0.03;
/** Seconds a headline stays before a less important one may replace it, and before news from the final duel may. */
const NEWS = 2.4;
const DUEL_NEWS = 1.2;

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Text, Container } = pixi;
  const theme = THEMES[params.look];
  const colorOf = (id: AlgorithmId) => (params.look === "dark" && LIGHTER[id]) || LOOKS[id].color;
  type Label = InstanceType<typeof Text>;

  const label = (text: string, size: number, fill: number, weight: "600" | "800" = "800"): Label => {
    const t = new Text({ text, style: { fontFamily: FONT, fontWeight: weight, fontSize: size, fill } });
    t.anchor.set(0.5);
    return t;
  };

  const background = new Graphics().rect(0, 0, width, height).fill({ color: theme.paper });
  const headline = label(hook, 82, theme.ink);
  headline.position.set(width / 2, 170);
  const rule = label("", 44, theme.ink);
  rule.position.set(width / 2, 500);
  const arena = new Container();
  arena.position.set(width / 2 - RADIUS, CENTER_Y - RADIUS);
  const empty = new Graphics();
  const land = new Graphics();
  const changing = new Graphics();
  const falling = new Graphics();
  const marks = new Container();
  const flying = new Graphics();
  const confettiGfx = new Graphics();
  const digit = label("3", 150, theme.ink);
  const countdown = new Container();
  countdown.position.set(width / 2, CENTER_Y);
  countdown.addChild(new Graphics().circle(0, 0, 120).fill({ color: theme.disc }).stroke({ width: 12, color: theme.ink }), digit);
  arena.addChild(empty, land, changing, falling, marks, flying);
  stage.addChild(background, arena);
  const paw = makePaw(ctx, width / 2, CENTER_Y, RADIUS, params.look);
  // On top, so that the numbers stay readable while tiles fly past.
  stage.addChild(headline, rule, confettiGfx, countdown);

  interface Card {
    box: InstanceType<typeof Container>;
    share: Label;
    tag: InstanceType<typeof Container>;
    ring: InstanceType<typeof Graphics>;
    strike: InstanceType<typeof Graphics>;
  }
  const cards: Card[] = [];
  let confetti: { x: number; y: number; vx: number; vy: number; size: number; color: number }[] = [];
  let tile = 0;
  let message = hook;
  let messageAt = -1;
  let celebrated = false;
  /** Who led the final duel when the headline last mentioned it, -1 before. */
  let duelLeader = -1;

  const say = (text: string, time: number) => {
    message = headline.text = text;
    messageAt = time;
  };
  const fitWidth = () => Math.min(1, (width - 2 * MARGIN) / (headline.width / headline.scale.x));

  function build(s: State) {
    tile = (2 * RADIUS) / s.board.width;
    const column = (width - 2 * MARGIN) / s.fighters.length;
    s.fighters.forEach((f, i) => {
      const look = LOOKS[f.id];
      const color = colorOf(f.id);
      const box = new Container();
      box.position.set(MARGIN + column * (i + 0.5), 350);
      const name = label(f.name, 64, color);
      name.position.set(0, -69);
      name.scale.set(Math.min(1, (column - 36) / name.width));
      const strike = new Graphics().rect(-name.width / 2 - 8, -71, name.width + 16, 7).fill({ color });
      const share = label("0%", 76, color);
      share.position.set(0, 10);
      const style = label(look.style, 32, theme.ink, "600");
      style.position.set(0, 74);
      style.scale.set(Math.min(1, (column - 16) / style.width));
      box.addChild(name, strike, share, style);
      stage.addChildAt(box, stage.getChildIndex(headline));

      const x = ((f.start % s.board.width) + 0.5) * tile;
      const y = (Math.floor(f.start / s.board.width) + 0.5) * tile;
      const ring = new Graphics().circle(0, 0, tile * 0.8).fill({ color: theme.spot }).stroke({ width: tile * 0.24, color: theme.spotEdge });
      // The name shows who starts where, and leaves once the fight is on.
      const tag = new Container();
      const text = label(f.name, 44, look.darkText || params.look === "dark" ? INK : WHITE);
      tag.addChild(new Graphics().roundRect(-text.width / 2 - 20, -34, text.width + 40, 68, 34).fill({ color }), text);
      ring.position.set(x, y);
      tag.position.set(x, y - 72);
      marks.addChild(ring, tag);
      cards.push({ box, share, tag, ring, strike });
    });
    addTiles(empty, s, s.board.tiles);
    empty.fill({ color: theme.empty });
  }

  /** `scale` shrinks tiles around their middle. */
  const addTiles = (g: InstanceType<typeof Graphics>, s: State, tiles: number[], scale = 1) => {
    const w = s.board.width;
    const size = (tile - GAP) * scale;
    for (const t of tiles) {
      g.roundRect(((t % w) + 0.5) * tile - size / 2, (Math.floor(t / w) + 0.5) * tile - size / 2, size, size, size * 0.16);
    }
  };

  function drawLand(s: State) {
    land.clear();
    s.fighters.forEach((f, i) => {
      if (!f.land) return;
      addTiles(land, s, s.board.tiles.filter((t) => s.owner[t] === i));
      land.fill({ color: colorOf(f.id) });
    });
  }

  /** Newly painted tiles: the old colour stays on top of the finished land while the new one grows over it, or while it fades. */
  function drawChanging(s: State, time: number) {
    changing.clear();
    if (params.paint === "instant") return;
    const ownerColor = (owner: number) => (owner === FREE ? theme.empty : colorOf(s.fighters[owner].id));
    for (const t of s.board.tiles) {
      const age = (time - s.since[t]) / params.paintSeconds;
      if (s.owner[t] === FREE || age >= 1) continue;
      // Slightly larger, so the edge of the tile underneath does not show.
      addTiles(changing, s, [t], 1.04);
      changing.fill({ color: ownerColor(s.before[t]), alpha: params.paint === "fade" ? 1 - age : 1 });
      if (params.paint !== "grow") continue;
      addTiles(changing, s, [t], 0.3 + 0.7 * easeOut(age));
      changing.fill({ color: ownerColor(s.owner[t]) });
    }
  }

  /** Lost land shrinks away, starting where that fighter started. */
  function drawFalling(s: State, time: number) {
    const w = s.board.width;
    falling.clear();
    for (const { fighter, tiles, at } of s.fallen) {
      if (time > at + HOLD + 0.1) continue;
      tiles.forEach((t, k) => {
        const size = tile * (1 - clamp((time - at - 0.1 - (0.3 * k) / tiles.length) / 0.2));
        if (size > 0) falling.roundRect(((t % w) + 0.5) * tile - size / 2, (Math.floor(t / w) + 0.5) * tile - size / 2, size, size, size * 0.15);
      });
      falling.fill({ color: colorOf(s.fighters[fighter].id) });
    }
  }

  /** Tiles the paw has hit fly off the way it swats, spin, and drop out of the picture. */
  function drawFlying(s: State, time: number) {
    const w = s.board.width;
    flying.clear();
    for (const { visit, at, hits, gone } of s.visits) {
      if (time > at + 3) continue;
      for (const hit of hits.slice(0, gone)) {
        const age = time - at - hit.at;
        // Scatter that looks random and is the same every time.
        const [a, b, c] = [12.9898, 78.233, 37.719].map((k) => Math.abs(Math.sin(hit.tile * k) * 43758.5453) % 1);
        const x = ((hit.tile % w) + 0.5) * tile;
        const y = (Math.floor(hit.tile / w) + 0.5) * tile;
        const { from, to } = visit.swats[hit.swat];
        const way = Math.sign(to - from);
        const [dx, dy] = [x / RADIUS - 1 - visit.shoulder.x, y / RADIUS - 1 - visit.shoulder.y];
        const reach = Math.hypot(dx, dy);
        const speed = 500 + 900 * a;
        const px = x + ((-dy / reach) * way * speed + 500 * (b - 0.5)) * age;
        const py = y + ((dx / reach) * way * speed - 500 * c - 200) * age + 1300 * age * age;
        if (py > height) continue;
        const half = (tile - GAP) * 0.5 * (1 + 0.5 * Math.min(1, age * 3));
        const turned = (b - 0.5) * 18 * age;
        const [cos, sin] = [half * Math.cos(turned), half * Math.sin(turned)];
        flying.poly([px + cos - sin, py + sin + cos, px - cos - sin, py - sin + cos, px - cos + sin, py - sin - cos, px + cos + sin, py + sin - cos]);
        flying.fill({ color: colorOf(s.fighters[hit.owner].id) });
      }
    }
  }

  function celebrate(color: number) {
    celebrated = true;
    for (let k = 0; k < 110; k++) {
      const angle = rng.range(0, Math.PI * 2);
      const speed = rng.range(300, 1300);
      confetti.push({
        x: width / 2, y: CENTER_Y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 500,
        size: rng.range(14, 30), color: rng.pick([color, color, theme.ink, ...ALGORITHMS.map(colorOf)]),
      });
    }
  }

  let last = 0;
  let drawn = "";
  return {
    update(s, f) {
      if (!cards.length) build(s);
      const dt = f.time - last;
      last = f.time;
      const left = standing(s);
      const needed = bar(s);

      const visited = s.visits[s.visits.length - 1];
      const progress = `${s.shown} ${visited?.gone}`;
      if (progress !== drawn) drawLand(s);
      drawn = progress;
      drawChanging(s, f.time);
      drawFalling(s, f.time);
      drawFlying(s, f.time);
      const coming = s.planned[s.visits.length];
      const wait = coming && left.length > 1 ? (coming.turn - s.turn) / s.rate : Infinity;
      if (wait < PEEK) paw.show(coming, -wait);
      else paw.show(visited?.visit ?? null, visited ? f.time - visited.at : 0);

      s.fighters.forEach((fighter, i) => {
        const { box, share, tag, ring, strike } = cards[i];
        const out = fighter.outAt >= 0;
        const part = fighter.land / s.board.tiles.length;
        const text = out ? "OUT" : `${Math.floor(part * 100)}%`;
        if (share.text !== text) share.text = text;
        strike.visible = out;
        ring.visible = !out;
        box.alpha = out ? 1 - 0.6 * clamp((f.time - fighter.outAt) / 0.4) : 1;
        // Numbers close to the bar throb.
        const danger = !out && left.length > 1 && needed > 0 && part < needed + DANGER;
        share.scale.set(out ? 1 + 0.5 * (1 - easeOut((f.time - fighter.outAt) / 0.4)) : danger ? 1.12 + 0.12 * Math.sin(f.time * 2 * Math.PI) : 1);
        tag.alpha = 1 - clamp((f.time - INTRO - 0.6) / 0.4);
      });

      const latest = s.fallen[s.fallen.length - 1];
      if (left.length === 1) {
        const text = `${left[0].name} wins!`;
        if (message !== text && f.time > latest.at + HOLD) say(text, f.time);
      } else if (latest && latest.at > messageAt) say(`${s.fighters[latest.fighter].name} is out!`, latest.at);
      else if (visited && visited.at > messageAt) say(`The cat hates ${s.fighters[visited.visit.target].name}!`, visited.at);
      else if (messageAt >= 0 && f.time > messageAt + (duelLeader < 0 ? NEWS : DUEL_NEWS)) {
        if (left.length > 2) {
          if (message !== "Who is next?") say("Who is next?", f.time);
        } else if (duelLeader < 0) {
          duelLeader = s.leader;
          say(`${left[0].name} or ${left[1].name}?`, f.time);
        } else if (duelLeader !== s.leader) {
          duelLeader = s.leader;
          say(`${s.fighters[duelLeader].name} strikes back!`, f.time);
        }
      }
      headline.scale.set(fitWidth() * (messageAt < 0 ? 1 : 1 + 0.12 * (1 - easeOut((f.time - messageAt) / 0.35))));

      const percent = Math.ceil(needed * 100);
      const words = left.length === 1 ? "" : percent > 0 ? `Below ${percent}% and you're out` : "Paint over each other to survive";
      if (rule.text !== words) rule.text = words;

      if (isFinished(s) && !celebrated) celebrate(colorOf(left[0].id));
      confettiGfx.clear();
      for (const c of confetti) {
        c.vy += 1500 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        confettiGfx.rect(c.x, c.y, c.size, c.size).fill({ color: c.color });
      }
      confetti = confetti.filter((c) => c.y < height);

      const leave = clamp((f.time - INTRO) / 0.25);
      countdown.visible = leave < 1;
      countdown.scale.set(1 - leave);
      const n = String(Math.max(1, 3 - Math.floor(f.time / track.BEAT)));
      if (digit.text !== n) digit.text = n;
      digit.scale.set(1 + 0.25 * (1 - easeOut((f.time % track.BEAT) / 0.25)));
    },
  };
}

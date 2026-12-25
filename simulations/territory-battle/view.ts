import { CHALK, DIM, track, type SimView, type ViewContext } from "@reels/core";
import { FREE } from "./board";
import { FIGHTER_IDS, fighterOf, wears } from "./fighters";
import { emberColor, groundColor, heatOf, makeFlames } from "./fire";
import { makeFlood } from "./flood";
import { makeGlow, settled } from "./glow";
import { bar, GLOAT, HOLD, INTRO, isFinished, rampager, standing, upcoming, type Params, type State } from "./logic";
import { weaponOf, type WeaponId } from "./weapons";
import { clamp, easeOut, mix, ramp } from "./weapons/effects";
import { makePaw } from "./weapons/paw";
import { scatter, type Scene } from "./weapons/weapon";

const INK = 0x2a2522;
const WHITE = 0xffffff;
interface Theme {
  dark: boolean;
  paper: number;
  empty: number;
  ink: number;
  /** Less important text. */
  soft: number;
  /** How dark the gaps between tiles are: 1 is the colour of the paper, less lets the tiles shine through. */
  gaps: number;
  /** How much of its colour land keeps where nobody fights over it, if it goes dim. */
  dim?: number;
}
const THEMES: Record<Params["look"], Theme> = {
  embers: { dark: true, paper: 0x111214, empty: 0x1d1f22, ink: CHALK, soft: 0x9d9ea3, gaps: 0.6, dim: DIM },
  graphite: { dark: true, paper: 0x1b1c1f, empty: 0x2a2c30, ink: 0xeceae6, soft: 0xa9a8a6, gaps: 0.45 },
  bright: { dark: false, paper: 0xf6f0e4, empty: 0xe6ddcc, ink: INK, soft: INK, gaps: 1 },
  dark: { dark: true, paper: 0x161210, empty: 0x2c2622, ink: 0xf0e6d6, soft: 0xf0e6d6, gaps: 1 },
};
const FONT = "Bricolage Grotesque, Arial, sans-serif";
const MARGIN = 36;
/** The circle ends above y = 1590; Shorts and TikTok cover the area below with their own buttons. */
const CENTER_Y = 1076;
const RADIUS = 504;
/** Space between tiles, and the most of a tile it may take. */
const GAP = 2.5;
const GAP_SHARE = 0.12;
/** Seconds new land glows before it goes dim. */
const GLOW = 0.9;
/** A weapon throws about so many pieces at most, however many tiles it hits, and none smaller than this. */
const PIECES = 400;
const PIECE = 13;
/** Colour of a piece that a hot weapon has just knocked off, and seconds until it has its own again. */
const MOLTEN = 0xffd45e;
const COOLS = 0.6;
/** How fast the circle stops shaking. */
const CALMS = 9;
/** How close to the bar, as a share of the circle, a fighter counts as in danger. */
const DANGER = 0.03;
/** The bar below a fighter's number, which is full at half the circle: whoever has that much cannot lose any more. */
const BAR = { y: 74, height: 26, full: 0.5 };
/** Seconds after GO until the bars take the place of the words that say how each one fights. */
const WORDS = 3.5;
/** Seconds a headline stays before it goes back to the question everybody is waiting on. */
const NEWS = 2.4;

/** How far something that was hit has moved after a while, in shares of the blow. */
const jolt = (age: number) => (age < 0 ? 0 : Math.exp(-age * CALMS) * Math.cos(age * 55));

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Text, Container } = pixi;
  const theme = THEMES[params.look];
  const colorOf = (id: (typeof FIGHTER_IDS)[number]) => fighterOf(id).colors[params.look];
  const worn = wears([params.first, params.second, params.third, params.fourth].slice(0, params.fighters));
  const colors = worn.map(colorOf);
  type Label = InstanceType<typeof Text>;

  const label = (text: string, size: number, fill: number, weight: "600" | "800" = "800"): Label => {
    const t = new Text({ text, style: { fontFamily: FONT, fontWeight: weight, fontSize: size, fill } });
    t.anchor.set(0.5);
    return t;
  };

  const background = new Graphics().rect(0, 0, width, height).fill({ color: theme.paper });
  const headline = label(hook, 82, theme.ink);
  headline.position.set(width / 2, 170);
  const rule = label("", 44, theme.soft);
  rule.position.set(width / 2, 500);
  const arena = new Container();
  arena.position.set(width / 2 - RADIUS, CENTER_Y - RADIUS);
  const land = new Container();
  const changing = new Graphics();
  const falling = new Graphics();
  const marks = new Container();
  const flying = new Graphics();
  const confettiGfx = new Graphics();
  const digit = label("3", 150, theme.ink);
  const countdown = new Container();
  countdown.position.set(width / 2, CENTER_Y);
  countdown.addChild(new Graphics().circle(0, 0, 120).fill({ color: theme.dark ? theme.paper : WHITE }).stroke({ width: 12, color: theme.ink }), digit);
  const scene: Scene = {
    pixi, ground: new Container(), sky: new Container(), radius: RADIUS, dark: theme.dark,
    edge: { left: -width / 2, right: width / 2, top: -CENTER_Y, bottom: height - CENTER_Y },
  };
  scene.ground.position.set(RADIUS);
  scene.sky.position.set(width / 2, CENTER_Y);
  const flames = new Container();
  const lit = new Container();
  arena.addChild(land, falling, lit, flames, scene.ground, marks, flying);
  stage.addChild(background, arena, scene.sky);
  /** The cat's last word. */
  const paw = makePaw(pixi, scene.sky, RADIUS, scene.edge, theme.dark);
  const weapons = new Map<WeaponId, ReturnType<ReturnType<typeof weaponOf>["view"]>>();
  let burn: ReturnType<typeof makeFlames>;
  let glow: ReturnType<typeof makeGlow> | undefined;
  /** Lies over the numbers too. Made when it is needed, as most of its work is done once. */
  const flooded = new Container();
  let flood: ReturnType<typeof makeFlood> | undefined;
  // On top, so that the numbers stay readable while tiles fly past.
  stage.addChild(flooded, headline, rule, confettiGfx, countdown);

  interface Card {
    box: InstanceType<typeof Container>;
    share: Label;
    tag: InstanceType<typeof Container>;
    ring: InstanceType<typeof Graphics>;
    strike: InstanceType<typeof Graphics>;
    style: Label;
    meter: InstanceType<typeof Graphics>;
    /** 0 to 1: how far it has swollen for a rampage. */
    wild: number;
  }
  const cards: Card[] = [];
  let confetti: { x: number; y: number; vx: number; vy: number; size: number; color: number }[] = [];
  let tile = 0;
  let message = hook;
  let messageAt = -1;
  let celebrated = false;
  /** Weapons that were announced. */
  let announced = 0;

  const say = (text: string, time: number) => {
    message = headline.text = text;
    messageAt = time;
  };
  const fitWidth = () => Math.min(1, (width - 2 * MARGIN) / (headline.width / headline.scale.x));

  function build(s: State) {
    tile = (2 * RADIUS) / s.board.width;
    const column = (width - 2 * MARGIN) / s.fighters.length;
    s.fighters.forEach((f, i) => {
      const look = fighterOf(f.id);
      const color = colors[i];
      const box = new Container();
      box.position.set(MARGIN + column * (i + 0.5), 350);
      const name = label(f.name, 64, color);
      name.position.set(0, -69);
      name.scale.set(Math.min(1, (column - 36) / name.width));
      const strike = new Graphics().rect(-name.width / 2 - 8, -71, name.width + 16, 7).fill({ color });
      const share = label("0%", 76, color);
      share.position.set(0, 10);
      const style = label(look.style, 32, theme.soft, "600");
      style.position.set(0, 74);
      style.scale.set(Math.min(1, (column - 16) / style.width));
      const meter = new Graphics();
      box.addChild(name, strike, meter, share, style);
      stage.addChildAt(box, stage.getChildIndex(flooded));

      const x = ((f.start % s.board.width) + 0.5) * tile;
      const y = (Math.floor(f.start / s.board.width) + 0.5) * tile;
      const ring = new Graphics().circle(0, 0, 21).fill({ color: theme.dark ? theme.ink : WHITE }).stroke({ width: 6.5, color: theme.dark ? theme.paper : INK });
      // The name shows who starts where, and leaves once the fight is on.
      const tag = new Container();
      const text = label(f.name, 44, fighterOf(worn[i]).darkText || theme.dark ? INK : WHITE);
      tag.addChild(new Graphics().roundRect(-text.width / 2 - 20, -34, text.width + 40, 68, 34).fill({ color }), text);
      ring.position.set(x, y);
      tag.position.set(x, y - 72);
      marks.addChild(ring, tag);
      cards.push({ box, share, tag, ring, strike, style, meter, wild: 0 });
    });
    addBoard(s);
    burn = makeFlames(pixi, flames, theme.dark, tile);
    if (theme.dim) glow = makeGlow(pixi, lit, s.board, 2 * RADIUS, GLOW, colors);
    for (const { weapon } of s.planned) if (!weapons.has(weapon)) weapons.set(weapon, weaponOf(weapon).view(scene));
  }

  /** The board as a picture with one pixel for each tile: thousands of shapes would take too long to draw. */
  let pixels = new Uint32Array(0);
  let picture: InstanceType<typeof pixi.BufferImageSource>;

  function addBoard(s: State) {
    const w = s.board.width;
    pixels = new Uint32Array(w * w);
    picture = new pixi.BufferImageSource({ resource: new Uint8Array(pixels.buffer), width: w, height: w, format: "rgba8unorm", scaleMode: "nearest" });
    const tiles = new pixi.Sprite(new pixi.Texture({ source: picture }));

    // The gaps lie over it as a second picture that never changes.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2 * RADIUS;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = `#${theme.paper.toString(16).padStart(6, "0")}`;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "destination-out";
    const size = tile - Math.min(GAP, tile * GAP_SHARE);
    pen.beginPath();
    for (const t of s.board.tiles) pen.roundRect(((t % w) + 0.5) * tile - size / 2, (Math.floor(t / w) + 0.5) * tile - size / 2, size, size, size * 0.16);
    pen.fill();
    const gaps = new pixi.Sprite(pixi.Texture.from(canvas));
    gaps.alpha = theme.gaps;
    for (const sprite of [tiles, gaps]) sprite.setSize(2 * RADIUS);
    land.addChild(tiles, changing, gaps);
  }

  /** What a tile looks like. In a theme with dim land, new land and borders are lit. */
  function tileColor(s: State, t: number, time: number, colors: number[], dimmed: number[]): number {
    const owner = s.owner[t];
    if (owner === FREE) {
      const cooled = (time - s.since[t]) / s.cools[t];
      if (cooled < 1) return emberColor(theme.empty, cooled, t);
      const heat = heatOf(s, t, time);
      return heat > 0 ? groundColor(theme.empty, heat, t, s.board.width, time) : theme.empty;
    }
    if (!theme.dim || s.board.next[t].some((n) => n >= 0 && s.owner[n] !== owner)) return colors[owner];
    return mix(dimmed[owner], colors[owner], clamp(1 - (time - s.since[t]) / GLOW));
  }

  function drawLand(s: State, time: number) {
    const w = s.board.width;
    const dimmed = colors.map((color) => (theme.dim ? settled(theme.paper, color, theme.dim) : color));
    const before = (t: number) => (s.before[t] === FREE ? theme.empty : colors[s.before[t]]);
    changing.clear();
    for (const t of s.board.tiles) {
      let color = tileColor(s, t, time, colors, dimmed);
      const age = (time - s.since[t]) / params.paintSeconds;
      if (s.owner[t] !== FREE && age < 1 && params.paint !== "instant") {
        // The new colour grows over the old one, or fades in.
        if (params.paint === "grow") {
          const size = tile * (0.3 + 0.7 * easeOut(age));
          changing.rect(((t % w) + 0.5) * tile - size / 2, (Math.floor(t / w) + 0.5) * tile - size / 2, size, size).fill({ color });
          color = before(t);
        } else color = mix(before(t), color, age);
      }
      // Red comes first in memory.
      pixels[t] = 0xff000000 | ((color & 255) << 16) | (color & 0xff00) | (color >> 16);
    }
    picture.update();
  }

  /** How much land a fighter has, and how much it needs to stay in. */
  function drawMeter({ meter }: Card, color: number, column: number, part: number, needed: number, danger: number) {
    const width = column - 40;
    const along = (share: number) => width * Math.min(1, share / BAR.full);
    const bar = (length: number) => meter.roundRect(-width / 2, BAR.y - BAR.height / 2, Math.max(BAR.height, length), BAR.height, BAR.height / 2);
    meter.clear();
    bar(width).fill({ color: theme.empty });
    bar(along(part)).fill({ color: mix(color, theme.ink, danger) });
    if (needed > 0) meter.rect(-width / 2 + along(needed) - 3, BAR.y - BAR.height, 6, 2 * BAR.height).fill({ color: theme.ink }).stroke({ width: 3, color: theme.paper });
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
      falling.fill({ color: theme.dim ? settled(theme.paper, colors[fighter], theme.dim) : colors[fighter] });
    }
  }

  /** Tiles that a weapon has hit fly off, spin, and drop out of the picture. */
  function drawFlying(s: State, time: number) {
    const w = s.board.width;
    flying.clear();
    for (const { weapon, at, hits, gone } of s.strikes) {
      if (time > at + 3) continue;
      const { hot } = weaponOf(weapon);
      const every = Math.ceil(hits.length / PIECES);
      for (let k = 0; k < gone; k += every) {
        const hit = hits[k];
        if (hit.owner === FREE) continue;
        const age = time - at - hit.at;
        const [a, b, c] = luckOf(hit.tile);
        const x = ((hit.tile % w) + 0.5) * tile;
        const y = (Math.floor(hit.tile / w) + 0.5) * tile;
        const speed = 500 + 900 * a;
        const px = x + (Math.cos(hit.push) * speed + 500 * (b - 0.5)) * age;
        const py = y + (Math.sin(hit.push) * speed - 500 * c - 200) * age + 1300 * age * age;
        if (py > height) continue;
        drawPiece(px, py, age, (b - 0.5) * 18 * age);
        flying.fill({ color: hot ? mix(MOLTEN, colors[hit.owner], ramp(age, 0.1, COOLS)) : colors[hit.owner] });
      }
    }
  }

  /** Everything flies away from where the paw came down. */
  function drawBurst(s: State, time: number) {
    if (!s.slam || time > s.slam.at + 3) return;
    const w = s.board.width;
    const every = Math.ceil(s.slam.tiles.length / (2 * PIECES));
    const age = time - s.slam.at;
    for (let k = 0; k < s.slam.gone; k += every) {
      const t = s.slam.tiles[k];
      const [a, b, c] = luckOf(t);
      const [x, y] = [((t % w) + 0.5) * tile, (Math.floor(t / w) + 0.5) * tile];
      const angle = Math.atan2(y - RADIUS, x - RADIUS) + (b - 0.5) * 0.7;
      const speed = 500 + 1300 * a;
      drawPiece(x + Math.cos(angle) * speed * age, y + (Math.sin(angle) * speed - 350 * c) * age + 1100 * age * age, age, (b - 0.5) * 18 * age);
    }
    flying.fill({ color: colors[s.fighters.findIndex((f) => f.outAt < 0)] });
  }

  /** Scatter that looks random and is the same every time. */
  const luckOf = (t: number) => [1, 2, 3].map((salt) => scatter(t, salt));

  function drawPiece(px: number, py: number, age: number, turned: number) {
    if (py > height) return;
    const half = Math.max(PIECE, tile - GAP) * 0.5 * (1 + 0.5 * Math.min(1, age * 3));
    const [cos, sin] = [half * Math.cos(turned), half * Math.sin(turned)];
    flying.poly([px + cos - sin, py + sin + cos, px - cos - sin, py - sin + cos, px - cos + sin, py - sin - cos, px + cos + sin, py + sin - cos]);
  }

  function celebrate(color: number) {
    celebrated = true;
    for (let k = 0; k < 110; k++) {
      const angle = rng.range(0, Math.PI * 2);
      const speed = rng.range(300, 1300);
      confetti.push({
        x: width / 2, y: CENTER_Y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 500,
        size: rng.range(14, 30), color: rng.pick([color, color, theme.ink, ...FIGHTER_IDS.map(colorOf)]),
      });
    }
  }

  let last = 0;
  return {
    update(s, f) {
      if (!cards.length) build(s);
      const dt = f.time - last;
      last = f.time;
      const left = standing(s);
      const needed = bar(s);

      drawLand(s, f.time);
      drawFalling(s, f.time);
      drawFlying(s, f.time);
      drawBurst(s, f.time);
      burn(s, f.time);
      const wild = rampager(s);
      glow?.(s, f.time, wild);
      const struck = s.strikes[s.strikes.length - 1];
      const next = upcoming(s);
      const coming = next && next.seconds < weaponOf(next.strike.weapon).warning ? next : null;
      for (const [id, draw] of weapons) {
        const last = s.strikes.findLast((strike) => strike.weapon === id);
        if (coming?.strike.weapon === id) draw(coming.strike.plan, -coming.seconds);
        else draw(last?.plan ?? null, last ? f.time - last.at : 0);
      }
      if (s.floodAt >= 0) {
        const color = colors[s.fighters.indexOf(left[0])];
        flood ??= makeFlood(pixi, flooded, { width, height, x: width / 2, y: CENTER_Y, radius: RADIUS, tile });
        // As dark as the board, whose gaps take away some of its light.
        flood(f.time - s.floodAt, color, mix(settled(theme.paper, color, theme.dim ?? 1), theme.paper, theme.gaps * (1 - (1 - GAP_SHARE) ** 2)));
      }
      paw.slam(s.ending === "cat" && s.filledAt >= 0 ? f.time - s.filledAt - GLOAT : -Infinity);

      s.fighters.forEach((fighter, i) => {
        const card = cards[i];
        const { box, share, tag, ring, strike, style, meter } = card;
        const out = fighter.outAt >= 0;
        const part = fighter.land / s.board.tiles.length;
        const text = out ? "OUT" : `${Math.floor(part * 100)}%`;
        if (share.text !== text) share.text = text;
        strike.visible = out;
        // Where each one started stops mattering soon, and white dots draw the eye.
        ring.alpha = tag.alpha = 1 - clamp((f.time - INTRO - 0.6) / 0.4);
        box.alpha = out ? 1 - 0.6 * clamp((f.time - fighter.outAt) / 0.4) : 1;
        // Numbers close to the bar throb.
        const danger = !out && left.length > 1 && needed > 0 && part < needed + DANGER;
        const throb = danger ? 0.5 + 0.5 * Math.sin(f.time * 2 * Math.PI) : 0;
        card.wild = clamp(card.wild + (i === wild ? dt : -dt) / 0.2);
        const swell = 0.3 * easeOut(card.wild) + 0.03 * card.wild * Math.sin(f.time * 26);
        share.scale.set(out ? 1 + 0.5 * (1 - easeOut((f.time - fighter.outAt) / 0.4)) : 1 + Math.max(0.24 * throb, swell));
        const meters = out ? 0 : clamp((f.time - INTRO - WORDS) / 0.4);
        style.alpha = out ? 0 : 1 - meters;
        meter.alpha = meters;
        if (meters) drawMeter(card, colors[i], (width - 2 * MARGIN) / s.fighters.length, part, left.length > 1 ? needed : 0, 0.6 * throb);
      });

      // The whole circle jumps when something hits it.
      let jump = s.slam ? 22 * jolt(f.time - s.slam.at) : s.floodAt >= 0 ? 26 * jolt(f.time - s.floodAt) : 0;
      if (struck) for (const { at, shake = 0 } of weaponOf(struck.weapon).moments(struck.plan)) jump += shake * jolt(f.time - struck.at - at);
      arena.position.set(width / 2 - RADIUS, CENTER_Y - RADIUS + jump);

      const latest = s.fallen[s.fallen.length - 1];
      if (left.length === 1) {
        const text = `${left[0].name} wins!`;
        if (s.slam) {
          if (s.slam.at > messageAt) say("The cat wins!", s.slam.at);
        } else if (message !== text && f.time > latest.at + HOLD) say(text, f.time);
      } else if (latest && latest.at > messageAt) say(`${s.fighters[latest.fighter].name} is out!`, latest.at);
      else if (struck && struck.at > messageAt) say(weaponOf(struck.weapon).news(s.fighters[struck.target].name), struck.at);
      else if (coming && announced <= s.strikes.length) {
        announced = s.strikes.length + 1;
        const { alert } = weaponOf(coming.strike.weapon);
        if (alert) say(alert, f.time);
      }
      else if (!coming && messageAt >= 0 && f.time > messageAt + NEWS) {
        const question = !latest ? hook : left.length > 2 ? "Who is next?" : `${left[0].name} or ${left[1].name}?`;
        if (message !== question) say(question, f.time);
      }
      headline.scale.set(fitWidth() * (messageAt < 0 ? 1 : 1 + 0.12 * (1 - easeOut((f.time - messageAt) / 0.35))));

      const percent = Math.ceil(needed * 100);
      const words = left.length === 1 ? "" : percent > 0 ? `Below ${percent}% and you're out` : "Paint over each other to survive";
      if (rule.text !== words) rule.text = words;

      if (isFinished(s) && !celebrated) celebrate(colors[s.fighters.indexOf(left[0])]);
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

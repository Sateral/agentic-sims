import { scatter, track, type SimView, type ViewContext } from "@reels/core";
import { CHALK, clamp, DIM, easeOut, fitted, label as text, makeConfetti, mix, ramp, type Label } from "@reels/drawing";
import { CIRCLE, FREE, placeOf } from "./board";
import { FIGHTER_IDS, fighterOf, wears } from "./fighters";
import { besideWall, CRACKS } from "./breakout";
import { emberColor, groundColor, heatOf, makeFlames } from "./fire";
import { makeFlood } from "./flood";
import { makeGlow, settled } from "./glow";
import { bar, breaking, GLOAT, HOLD, INTRO, isFinished, rampager, standing, upcoming, type State } from "./logic";
import { castOf, type Params } from "./settings";
import { makeWall } from "./wall";
import { weaponOf, type WeaponId } from "./weapons";
import { makePaw } from "./weapons/paw";
import type { Scene } from "./weapons/weapon";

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
const MARGIN = 36;
const { y: CENTER_Y, radius: RADIUS } = CIRCLE;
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
/** Behind the numbers once there are cracks and land under them: from here to there, and how much of that land it hides. */
const PLATE = { top: 92, bottom: 548, side: 22, alpha: 0.84 };
/** How fast the new ground comes up when the circle breaks open, in circle radii per second, how many of them its front is wide, and how bright. */
const RISES = 4.2;
const FRONT = 0.8;
const FLARE = 0.55;
/** Seconds until all of it is up. */
const UP = 1;
/** Seconds a headline stays before it goes back to the question everybody is waiting on. */
const NEWS = 2.4;

const CRACKING = "The circle is cracking!";

/** How far something that was hit has moved after a while, in shares of the blow. */
const jolt = (age: number) => (age < 0 ? 0 : Math.exp(-age * CALMS) * Math.cos(age * 55));

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Container } = pixi;
  const theme = THEMES[params.look];
  const colorOf = (id: (typeof FIGHTER_IDS)[number]) => fighterOf(id).colors[params.look];
  const worn = wears(castOf(params));
  const colors = worn.map(colorOf);

  /** Everything written here is centred on its place. */
  const label = (words: string, size: number, fill: number, weight?: "600" | "800"): Label => {
    const t = text(pixi, words, size, fill, weight);
    t.anchor.set(0.5);
    return t;
  };

  const background = new Graphics().rect(0, 0, width, height).fill({ color: theme.paper });
  const headline = label(hook, 82, theme.ink);
  headline.position.set(width / 2, 170);
  const rule = label("", 44, theme.soft);
  rule.position.set(width / 2, 500);
  /** Everything that shakes. Here and in the sky the middle of the circle is at 0, 0. */
  const arena = new Container();
  arena.position.set(width / 2, CENTER_Y);
  const land = new Container();
  const changing = new Graphics();
  const falling = new Graphics();
  const marks = new Container();
  const flying = new Graphics();
  const confetti = makeConfetti(pixi, rng, height);
  const digit = label("3", 150, theme.ink);
  const countdown = new Container();
  countdown.position.set(width / 2, CENTER_Y);
  countdown.addChild(new Graphics().circle(0, 0, 120).fill({ color: theme.dark ? theme.paper : WHITE }).stroke({ width: 12, color: theme.ink }), digit);
  const scene: Scene = {
    pixi, ground: new Container(), sky: new Container(), radius: RADIUS, dark: theme.dark,
    edge: { left: -width / 2, right: width / 2, top: -CENTER_Y, bottom: height - CENTER_Y },
  };
  scene.sky.position.set(width / 2, CENTER_Y);
  const flames = new Container();
  const lit = new Container();
  const around = new Container();
  arena.addChild(around, land, falling, lit, flames, scene.ground, marks, flying);
  const plate = new Graphics().roundRect(PLATE.side, PLATE.top, width - 2 * PLATE.side, PLATE.bottom - PLATE.top, 40).fill({ color: theme.paper, alpha: PLATE.alpha });
  plate.alpha = 0;
  const debris = new Container();
  debris.position = scene.sky.position;
  stage.addChild(background, arena, debris, plate, scene.sky);
  /** The cat's last word. */
  const paw = makePaw(pixi, scene.sky, RADIUS, scene.edge, theme.dark);
  const weapons = new Map<WeaponId, ReturnType<ReturnType<typeof weaponOf>["view"]>>();
  let burn: ReturnType<typeof makeFlames>;
  let glow: ReturnType<typeof makeGlow> | undefined;
  let wall: ReturnType<typeof makeWall> | undefined;
  /** Lies over the numbers too. Made when it is needed, as most of its work is done once. */
  const flooded = new Container();
  let flood: ReturnType<typeof makeFlood> | undefined;
  // On top, so that the numbers stay readable while tiles fly past.
  stage.addChild(flooded, headline, rule, confetti.layer, countdown);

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
  const fitWidth = () => fitted(headline, width - 2 * MARGIN);

  /** Where the middle of a tile is. */
  const spot = (s: State, t: number) => {
    const { x, y } = placeOf(s.board, t);
    return { x: x * tile, y: y * tile };
  };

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

      const { x, y } = spot(s, f.start);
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
    if (theme.dim) glow = makeGlow(pixi, lit, s.board, tile, GLOW, colors);
    if (s.breakout) wall = makeWall(pixi, around, debris, s.breakout.cracks, { ...theme, radius: RADIUS });
    for (const { weapon } of s.planned) if (!weapons.has(weapon)) weapons.set(weapon, weaponOf(weapon).view(scene));
  }

  /** The grid as a picture with one pixel for each tile: thousands of shapes would take too long to draw. */
  let pixels = new Uint32Array(0);
  let picture: InstanceType<typeof pixi.BufferImageSource>;

  function addBoard(s: State) {
    const { columns, rows } = s.board;
    pixels = new Uint32Array(columns * rows);
    picture = new pixi.BufferImageSource({ resource: new Uint8Array(pixels.buffer), width: columns, height: rows, format: "rgba8unorm", scaleMode: "nearest" });
    const tiles = new pixi.Sprite(new pixi.Texture({ source: picture }));

    // The gaps lie over it as a second picture that never changes.
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(columns * tile);
    canvas.height = Math.round(rows * tile);
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = `#${theme.paper.toString(16).padStart(6, "0")}`;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "destination-out";
    const size = tile - Math.min(GAP, tile * GAP_SHARE);
    pen.beginPath();
    for (const t of (s.open ?? s.board).tiles) pen.roundRect(((t % columns) + 0.5) * tile - size / 2, (Math.floor(t / columns) + 0.5) * tile - size / 2, size, size, size * 0.16);
    pen.fill();
    const gaps = new pixi.Sprite(pixi.Texture.from(canvas));
    gaps.alpha = theme.gaps;
    for (const sprite of [tiles, gaps]) {
      sprite.anchor.set(0.5);
      sprite.setSize(columns * tile, rows * tile);
    }
    land.addChild(tiles, changing, gaps);
  }

  /** The light of the wave below, for each degree from -180. */
  let front: number[] = [];

  /** Ground that nobody holds. Outside the circle it comes up in a wave when that breaks open, lit by what was behind the wall. */
  function emptyAt(s: State, t: number, time: number): number {
    const since = time - s.brokeAt;
    if (s.brokeAt < 0 || since >= UP) return theme.empty;
    const { x, y } = placeOf(s.board, t);
    const away = (2 * Math.hypot(x, y)) / s.board.width - 1;
    const reached = since * RISES - away;
    if (away <= 0 || reached > 2 * FRONT) return theme.empty;
    if (reached < 0) return theme.paper;
    return mix(theme.empty, front[Math.floor((Math.atan2(y, x) / Math.PI + 1) * 180) % 360], FLARE * (1 - reached / (2 * FRONT)) ** 1.5);
  }

  /** What a tile looks like. In a theme with dim land, new land and borders are lit. */
  function tileColor(s: State, t: number, time: number, colors: number[], dimmed: number[]): number {
    const owner = s.owner[t];
    if (owner === FREE) {
      const cooled = (time - s.since[t]) / s.cools[t];
      if (cooled < 1) return emberColor(theme.empty, cooled, t);
      const heat = heatOf(s, t, time);
      return heat > 0 ? groundColor(theme.empty, heat, t, s.board.columns, time) : emptyAt(s, t, time);
    }
    if (!theme.dim || s.board.next[t].some((n) => n >= 0 && s.owner[n] !== owner)) return colors[owner];
    return mix(dimmed[owner], colors[owner], clamp(1 - (time - s.since[t]) / GLOW));
  }

  function drawLand(s: State, time: number) {
    if (s.brokeAt >= 0 && time - s.brokeAt < UP) front = Array.from({ length: 360 }, (_, k) => lightAt(s, ((k + 0.5) / 180 - 1) * Math.PI));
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
          const { x, y } = spot(s, t);
          changing.rect(x - size / 2, y - size / 2, size, size).fill({ color });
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
    falling.clear();
    for (const { fighter, tiles, at } of s.fallen) {
      if (time > at + HOLD + 0.1) continue;
      tiles.forEach((t, k) => {
        const size = tile * (1 - clamp((time - at - 0.1 - (0.3 * k) / tiles.length) / 0.2));
        const { x, y } = spot(s, t);
        if (size > 0) falling.roundRect(x - size / 2, y - size / 2, size, size, size * 0.15);
      });
      falling.fill({ color: theme.dim ? settled(theme.paper, colors[fighter], theme.dim) : colors[fighter] });
    }
  }

  /** Tiles that a weapon has hit fly off, spin, and drop out of the picture. */
  function drawFlying(s: State, time: number) {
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
        const { x, y } = spot(s, hit.tile);
        const speed = 500 + 900 * a;
        const px = x + (Math.cos(hit.push) * speed + 500 * (b - 0.5)) * age;
        const py = y + (Math.sin(hit.push) * speed - 500 * c - 200) * age + 1300 * age * age;
        if (py > height - CENTER_Y) continue;
        drawPiece(px, py, age, (b - 0.5) * 18 * age);
        flying.fill({ color: hot ? mix(MOLTEN, colors[hit.owner], ramp(age, 0.1, COOLS)) : colors[hit.owner] });
      }
    }
  }

  /** The light that comes through the wall in some direction: that of whoever is behind it, or grey. */
  const lightAt = (s: State, angle: number) => colors[besideWall(s.board, s.owner, angle)] ?? theme.soft;

  /** Everything flies away from where the paw came down. */
  function drawBurst(s: State, time: number) {
    if (!s.slam || time > s.slam.at + 3) return;
    const every = Math.ceil(s.slam.tiles.length / (2 * PIECES));
    const age = time - s.slam.at;
    for (let k = 0; k < s.slam.gone; k += every) {
      const t = s.slam.tiles[k];
      const [a, b, c] = luckOf(t);
      const { x, y } = spot(s, t);
      const angle = Math.atan2(y, x) + (b - 0.5) * 0.7;
      const speed = 500 + 1300 * a;
      drawPiece(x + Math.cos(angle) * speed * age, y + (Math.sin(angle) * speed - 350 * c) * age + 1100 * age * age, age, (b - 0.5) * 18 * age);
    }
    flying.fill({ color: colors[s.fighters.findIndex((f) => f.outAt < 0)] });
  }

  /** Scatter that looks random and is the same every time. */
  const luckOf = (t: number) => [1, 2, 3].map((salt) => scatter(t, salt));

  function drawPiece(px: number, py: number, age: number, turned: number) {
    if (py > height - CENTER_Y) return;
    const half = Math.max(PIECE, tile - GAP) * 0.5 * (1 + 0.5 * Math.min(1, age * 3));
    const [cos, sin] = [half * Math.cos(turned), half * Math.sin(turned)];
    flying.poly([px + cos - sin, py + sin + cos, px - cos - sin, py - sin + cos, px - cos + sin, py - sin - cos, px + cos + sin, py + sin - cos]);
  }

  function celebrate(color: number) {
    celebrated = true;
    confetti.burst({
      x: width / 2, y: CENTER_Y, count: 110, speed: [300, 1300], lift: 500, size: [14, 30],
      colors: [color, color, theme.ink, ...FIGHTER_IDS.map(colorOf)],
    });
  }

  let last = 0;
  return {
    update(s, f) {
      if (!cards.length) build(s);
      const dt = f.time - last;
      last = f.time;
      const left = standing(s);

      drawLand(s, f.time);
      drawFalling(s, f.time);
      drawFlying(s, f.time);
      drawBurst(s, f.time);
      burn(s, f.time);
      const broken = breaking(s);
      wall?.(broken, (angle) => lightAt(s, angle));
      plate.alpha = broken === null ? 0 : clamp((broken - CRACKS[0]) / 0.4);
      // Everyone has a smaller share of the whole screen than of the circle. The numbers run down to it.
      const tiles = s.board.area + (s.board.tiles.length - s.board.area) * easeOut(((broken ?? 0) - 0.1) / 0.6);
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
      const needed = (bar(s) * s.board.tiles.length) / tiles;
      paw.slam(s.ending === "cat" && s.filledAt >= 0 ? f.time - s.filledAt - GLOAT : -Infinity);

      s.fighters.forEach((fighter, i) => {
        const card = cards[i];
        const { box, share, tag, ring, strike, style, meter } = card;
        const out = fighter.outAt >= 0;
        const part = fighter.land / tiles;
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
      if (broken !== null) jump += CRACKS.reduce((sum, at, k) => sum + (5 + 3 * k) * jolt(broken - at), 40 * jolt(broken));
      arena.position.set(width / 2, CENTER_Y + jump);
      // Land that covers the whole screen comes a little closer as it jumps, so that no edge of it shows.
      arena.scale.set(s.brokeAt < 0 ? 1 : 1 + Math.abs(jump) / (height - CENTER_Y));

      const latest = s.fallen[s.fallen.length - 1];
      if (left.length === 1) {
        const text = `${left[0].name} wins!`;
        if (s.slam) {
          if (s.slam.at > messageAt) say("The cat wins!", s.slam.at);
        } else if (message !== text && f.time > latest.at + HOLD) say(text, f.time);
      } else if (latest && latest.at > messageAt) say(`${s.fighters[latest.fighter].name} is out!`, latest.at);
      else if (struck && struck.at > messageAt) say(weaponOf(struck.weapon).news(s.fighters[struck.target].name), struck.at);
      else if (s.brokeAt > messageAt) say("The circle broke open!", s.brokeAt);
      else if (broken !== null && broken < 0) {
        if (message !== CRACKING) say(CRACKING, f.time);
      } else if (coming && announced <= s.strikes.length) {
        announced = s.strikes.length + 1;
        const { alert } = weaponOf(coming.strike.weapon);
        if (alert) say(alert, f.time);
      }
      else if (!coming && messageAt >= 0 && f.time > messageAt + NEWS) {
        const question = !latest ? "Who goes out first?" : left.length > 2 ? "Who is next?" : `${left[0].name} or ${left[1].name}?`;
        if (message !== question) say(question, f.time);
      }
      headline.scale.set(fitWidth() * (messageAt < 0 ? 1 : 1 + 0.12 * (1 - easeOut((f.time - messageAt) / 0.35))));

      const percent = Math.ceil(needed * 100);
      const words = left.length === 1 ? "" : percent > 0 ? `Below ${percent}% and you're out` : "Paint over each other to survive";
      if (rule.text !== words) rule.text = words;

      if (isFinished(s) && !celebrated) celebrate(colors[s.fighters.indexOf(left[0])]);
      confetti.draw(dt);

      const leave = clamp((f.time - INTRO) / 0.25);
      countdown.visible = leave < 1;
      countdown.scale.set(1 - leave);
      const n = String(Math.max(1, 3 - Math.floor(f.time / track.BEAT)));
      if (digit.text !== n) digit.text = n;
      digit.scale.set(1 + 0.25 * (1 - easeOut((f.time % track.BEAT) / 0.25)));
    },
  };
}

import type { SimView, ViewContext } from "@reels/core";
import type { AlgorithmId } from "./algorithms";
import { BEAT, INTRO, type Params, type Racer, type State } from "./logic";

/** Each algorithm keeps its colour and one-line character across videos. */
const LOOKS: Record<AlgorithmId, { color: number; style: string }> = {
  bfs: { color: 0x8fc1ff, style: "Spreads out evenly" },
  dfs: { color: 0xff8468, style: "Commits to one path" },
  astar: { color: 0xffd54a, style: "Plans the shortest way" },
  greedy: { color: 0x5fe3a1, style: "Runs at the exit" },
  twoway: { color: 0xd3a6ff, style: "Starts from both ends" },
  tremaux: { color: 0xffa9cf, style: "Marks where it has been" },
  wall: { color: 0xc6e85a, style: "Never lets go of the wall" },
  random: { color: 0xf3ead9, style: "Guesses every time" },
};
const INK = 0x14110f;
const WHITE = 0xffffff;
const FONT = "Bricolage Grotesque, Arial, sans-serif";

// Everything that matters sits above y = 1590; Shorts and TikTok cover the area below with their own buttons.
const MAZE_TOP = 470;
const MAZE_BOTTOM = 1590;
const MARGIN = 36;

/** Seconds a newly explored tile takes to cool from white to the racer's colour. */
const COOL = 0.6;

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

/** Hue ranges, in degrees, that look good behind the maze: violet to brick red, and green to teal. */
const HUES = [
  [290, 392],
  [145, 238],
] as const;

/**
 * Background colour, which is also the maze walls. `start` picks a range and a
 * place in it; the colour then drifts back and forth, crossing most of the
 * range in one video. Brightness never changes, so white text and the racers
 * stay readable. Pure blue looks harsh on a phone and dark yellow looks muddy,
 * so neither is in range.
 */
function wallColor(start: number, time: number): number {
  const [from, to] = HUES[start < 0.5 ? 0 : 1];
  const swing = ((start * 4) % 2) + time * 0.04;
  const place = 1 - Math.abs((swing % 2) - 1);
  const hue = ((from + (to - from) * place) * Math.PI) / 180;
  const [L, a, b] = [0.45, 0.13 * Math.cos(hue), 0.13 * Math.sin(hue)];
  // OKLab to sRGB.
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channel = (v: number) => {
    const c = Math.max(0, Math.min(1, v));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  };
  return (
    (channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) << 16) |
    (channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) << 8) |
    channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  );
}

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Text, Container } = pixi;
  type Gfx = InstanceType<typeof Graphics>;
  type Label = InstanceType<typeof Text>;

  const label = (text: string, size: number, fill: number, weight: "600" | "800" = "800"): Label =>
    new Text({ text, style: { fontFamily: FONT, fontWeight: weight, fontSize: size, fill } });

  const background = new Graphics().rect(0, 0, width, height).fill({ color: WHITE });
  stage.addChild(background);

  const headline = label(hook, 82, WHITE);
  headline.anchor.set(0.5);
  headline.position.set(width / 2, 190);
  const hookScale = Math.min(1, (width - 2 * MARGIN) / headline.width);
  headline.scale.set(hookScale);

  interface Runner {
    explored: Gfx;
    live: Gfx;
    big: Label;
    small: Label;
    drawn: number;
  }
  const runners: Runner[] = [];
  const maze = new Container();
  const route = new Graphics();
  const markers = new Graphics();
  const confettiGfx = new Graphics();
  const countdown = new Container();
  const digit = label("3", 104, INK);
  let confetti: { x: number; y: number; vx: number; vy: number; size: number; color: number }[] = [];
  let pitch = 0;
  let tiles = 0;
  let announced = false;

  const px = (tile: number) => ((tile % tiles) / 2) * pitch;
  const py = (tile: number) => (Math.floor(tile / tiles) / 2) * pitch;

  /** Line from one tile towards another; `t` is how far along it to go. */
  const segment = (g: Gfx, a: number, b: number, t = 1) => {
    const x = px(a);
    const y = py(a);
    // The tiny offset gives zero-length lines a direction, so their round caps still draw.
    g.moveTo(x, y).lineTo(x + (px(b) - x) * t + 0.01, y + (py(b) - y) * t);
  };

  function build(s: State) {
    tiles = s.maze.width;
    const cols = (tiles - 1) / 2;
    const rows = (s.maze.open.length / tiles - 1) / 2;
    pitch = Math.min((width - 2 * MARGIN) / cols, (MAZE_BOTTOM - MAZE_TOP) / rows);
    maze.position.set((width - cols * pitch) / 2, MAZE_TOP);

    const floor = new Graphics();
    s.maze.open.forEach((open, tile) => {
      if (!open) return;
      if (s.maze.open[tile + 1]) segment(floor, tile, tile + 1);
      if (s.maze.open[tile + tiles]) segment(floor, tile, tile + tiles);
    });
    floor.stroke({ width: pitch * 0.8, color: INK, cap: "round", join: "round" });
    maze.addChild(floor);
    stage.addChild(headline, maze);

    s.racers.forEach((r, i) => {
      const look = LOOKS[r.id];
      const edge = i === 0 ? MARGIN : width - MARGIN;
      // Name plate in the racer's colour, with the distance left next to it.
      const name = label(r.name, 72, INK);
      name.scale.set(Math.min(1, 236 / name.width));
      const plateWidth = name.width + 48;
      const plate = new Graphics().roundRect(0, 0, plateWidth, 96, 18).fill({ color: look.color });
      plate.position.set(i === 0 ? edge : edge - plateWidth, 296);
      name.anchor.set(0.5);
      name.position.set(plate.x + plateWidth / 2, plate.y + 46);
      const style = label(look.style, 36, WHITE, "600");
      style.anchor.set(i, 0);
      style.position.set(edge, 402);
      const inner = i === 0 ? plate.x + plateWidth + 20 : plate.x - 20;
      const big = label(String(s.startDist), 60, WHITE);
      big.anchor.set(i, 0.5);
      big.position.set(inner, 326);
      const small = label("squares away", 28, WHITE, "600");
      small.anchor.set(i, 0.5);
      small.position.set(inner, 374);
      stage.addChild(plate, name, style, big, small);

      // Two lanes per corridor: a diagonal shift keeps them side by side both across and down.
      const lane = (i === 0 ? -1 : 1) * pitch * 0.17;
      const explored = new Graphics();
      const live = new Graphics();
      explored.position.set(lane);
      live.position.set(lane);
      maze.addChild(explored, live);
      runners.push({ explored, live, big, small, drawn: 0 });
    });

    maze.addChild(route, markers);
    digit.anchor.set(0.5);
    countdown.position.set(Math.max(96, Math.min(width - 96, maze.x + px(s.start))), maze.y + py(s.start));
    countdown.addChild(new Graphics().circle(0, 0, 84).fill({ color: WHITE }), digit);
    stage.addChild(confettiGfx, countdown);
  }

  function drawMarkers(s: State, time: number) {
    const g = markers.clear();
    const unit = pitch * 0.32;
    const x = px(s.goal);
    const y = py(s.goal);
    const wave = (time / (2 * BEAT)) % 1;
    g.circle(x, y, pitch * (0.5 + 0.9 * wave)).stroke({ width: 5, color: WHITE, alpha: 1 - wave });
    // Finish flag: a two by two checkerboard.
    g.rect(x - unit - 4, y - unit - 4, 2 * unit + 8, 2 * unit + 8).fill({ color: WHITE });
    g.rect(x - unit, y - unit, unit, unit).rect(x, y, unit, unit).fill({ color: INK });
    g.circle(px(s.start), py(s.start), pitch * 0.3).fill({ color: WHITE });
  }

  function drawRacer(s: State, r: Racer, b: Runner, time: number) {
    const { color } = LOOKS[r.id];
    const track = pitch * 0.27;
    // Tiles explored, counting the one being walked into right now as a fraction.
    const reached = r.place ? r.order.length : Math.max(0, r.progress - 1 + s.clock);

    // Finished tiles never change, so each is added once.
    if (b.drawn < Math.floor(reached)) {
      for (; b.drawn < Math.floor(reached); b.drawn++) segment(b.explored, r.from[b.drawn], r.order[b.drawn]);
      b.explored.stroke({ width: track, color, cap: "round", join: "round" });
    }

    const g = b.live.clear();
    const sinceFound = r.place ? time - r.foundAt : 0;
    for (let k = Math.max(0, Math.ceil(reached - COOL * s.rate)); k < Math.min(r.progress, reached + 1); k++) {
      const heat = 1 - ((reached - k) / s.rate + sinceFound) / COOL;
      if (heat <= 0) continue;
      segment(g, r.from[k], r.order[k], clamp(reached - k));
      g.stroke({ width: track, color: mix(color, WHITE, clamp(heat)), cap: "round", join: "round" });
    }

    if (r.place) {
      b.big.scale.set(1 + 0.4 * (1 - easeOut(sinceFound / 0.4)));
      if (r.place === 1) drawRoute(r, sinceFound);
    }
    const big = r.place ? (r.place === 1 ? "1st" : "2nd") : String(r.best);
    if (b.big.text !== big) b.big.text = big;
    const small = r.place ? `${r.order.length} moves` : "squares away";
    if (b.small.text !== small) b.small.text = small;
  }

  /** The winner's way out, start to exit, down the middle of the corridor. */
  function drawRoute(r: Racer, since: number) {
    route.clear();
    const upTo = easeOut(since / 1.2) * (r.path.length - 1);
    route.moveTo(px(r.path[0]), py(r.path[0]));
    for (let k = 1; k <= Math.ceil(upTo); k++) {
      const t = Math.min(1, upTo - (k - 1));
      const [ax, ay, bx, by] = [px(r.path[k - 1]), py(r.path[k - 1]), px(r.path[k]), py(r.path[k])];
      route.lineTo(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
    route.stroke({ width: pitch * 0.4, color: WHITE, cap: "round", join: "round" });
  }

  function announce(s: State) {
    announced = true;
    const winners = s.racers.filter((r) => r.place === 1);
    headline.text = winners.length === 1 ? `${winners[0].name} gets out first!` : "It's a tie!";
    const x = maze.x + px(s.goal);
    const y = maze.y + py(s.goal);
    for (let k = 0; k < 70; k++) {
      const angle = rng.range(0, Math.PI * 2);
      const speed = rng.range(200, 1000);
      confetti.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 380,
        size: rng.range(12, 26),
        color: rng.pick([WHITE, ...winners.map((r) => LOOKS[r.id].color)]),
      });
    }
  }

  let last = 0;
  return {
    update(s, f) {
      if (!runners.length) build(s);
      const dt = f.time - last;
      last = f.time;

      s.racers.forEach((r, i) => drawRacer(s, r, runners[i], f.time));
      drawMarkers(s, f.time);
      background.tint = wallColor(params.color, f.time);

      if (s.finished) {
        if (!announced) announce(s);
        const since = f.time - s.racers.find((r) => r.place === 1)!.foundAt;
        headline.scale.set(1 + 0.12 * (1 - easeOut(since / 0.35)));
        // The search steps back so the winning route stands out.
        const dim = mix(WHITE, 0x707070, clamp(since / 0.5));
        for (const b of runners) b.explored.tint = b.live.tint = dim;
      }

      confettiGfx.clear();
      for (const c of confetti) {
        c.vy += 1500 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        confettiGfx.rect(c.x, c.y, c.size, c.size).fill({ color: c.color });
      }
      confetti = confetti.filter((c) => c.y < height);

      // The countdown sits on the start, so eyes are there on go, then shrinks into the start dot.
      const leave = clamp((f.time - INTRO) / 0.25);
      countdown.visible = leave < 1;
      const n = String(Math.max(1, 3 - Math.floor(f.time / BEAT)));
      if (digit.text !== n) digit.text = n;
      digit.scale.set(1 + 0.25 * (1 - easeOut((f.time % BEAT) / 0.25)));
      countdown.scale.set(1 - leave);
    },
  };
}

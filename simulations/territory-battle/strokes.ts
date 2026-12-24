import type { Rng } from "@reels/core";
import type { Board } from "./board";

/** Fighters that draw. Each is recognised by the shapes it makes, long before its name is read. */
export const DRAWERS = ["lightning", "bubbles", "rays", "snake", "swirl", "rocket"] as const;
export type DrawerId = (typeof DRAWERS)[number];

/** Thin lines are erratic and cut everybody's land to pieces. Thick ones strike thin, then swell, and are easier to follow. */
export const LINES = ["thin", "thick"] as const;
export type Lines = (typeof LINES)[number];

interface Style {
  /** How many strokes each fighter draws at the same time. More of them grow slower, as a turn is still one tile. */
  pens: Record<DrawerId, number>;
  /** Half the width of bolts and beams where they are widest, as a share of the board's width. */
  half: number;
  /** How many tiles of a rival a bolt or a beam takes before it gets stuck. */
  reach: (board: Board) => number;
  /** Beams that go all around from the start, before the others fill up what is left between them. */
  firstBeams: number;
  /** Rounds of the thin arm in each ring of the swirl. */
  arms: number;
  /** Radius of the rocket's blast, as a share of the board's width. It has to keep up with the others. */
  blast: [number, number];
  /** How long a tile holds out with one rival on three sides, in turns per tile. Ten times as long in the beginning. */
  holdsOut: number;
}
export const STYLES: Record<Lines, Style> = {
  thin: {
    pens: { lightning: 6, bubbles: 4, rays: 8, snake: 1, swirl: 1, rocket: 3 },
    half: 0,
    reach: ({ width }) => 0.07 * width,
    firstBeams: 24,
    arms: 4,
    blast: [0.07, 0.12],
    holdsOut: 0.025,
  },
  thick: {
    pens: { lightning: 2, bubbles: 4, rays: 3, snake: 1, swirl: 1, rocket: 3 },
    half: 0.0166,
    reach: ({ tiles }) => 0.01 * tiles.length,
    firstBeams: 12,
    arms: 2,
    blast: [0.085, 0.14],
    holdsOut: 0.01,
  },
};

/** What a fighter knows when it plans a stroke. */
export interface Sight {
  /** A tile it can paint now, next to its land. */
  to: number;
  /** A tile of the rival with the most land, or -1. */
  rival: number;
}

export interface Stroke {
  /** The tiles a pen goes over, in order. It passes over those that it cannot paint. */
  path: number[];
  /** How many tiles of rivals it paints before it ends. */
  reach: number;
  /** For so many tiles from the start it flies over the land of rivals, and leaves a trail only where nobody owns any. */
  flight: number;
}
export type Planner = (sight: Sight) => Stroke;

const TURN = Math.PI * 2;
const GOLDEN = TURN * 0.381966;

export function makePlanner(id: DrawerId, board: Board, start: number, rng: Rng, style: Style): Planner {
  const plan = makePath(id, board, start, rng, style);
  const reach = id === "lightning" || id === "rays" ? style.reach(board) : Infinity;
  return (sight) => {
    const path = plan(sight);
    return { path, reach, flight: id === "rocket" ? path.indexOf(sight.rival) : 0 };
  };
}

function makePath(id: DrawerId, board: Board, start: number, rng: Rng, style: Style): (sight: Sight) => number[] {
  const { width } = board;
  const inside = new Uint8Array(width * width);
  for (const t of board.tiles) inside[t] = 1;
  const xOf = (t: number) => t % width;
  const yOf = (t: number) => Math.floor(t / width);
  const [sx, sy] = [xOf(start), yOf(start)];
  /** Adds the tile at a point, if there is one. */
  const dot = (path: number[], x: number, y: number) => {
    const [cx, cy] = [Math.round(x), Math.round(y)];
    if (cx < 0 || cy < 0 || cx >= width || cy >= width) return;
    const t = cy * width + cx;
    if (inside[t] && path[path.length - 1] !== t) path.push(t);
  };
  const line = (path: number[], x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
    for (let k = 0; k <= steps; k++) dot(path, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
  };
  /** A disc, from its edge inwards or from its middle outwards, around the circle from `from`. */
  const disc = (path: number[], x: number, y: number, radius: number, inwards: boolean, from = 0) => {
    const spots: { t: number; ring: number; angle: number }[] = [];
    for (let dy = -Math.ceil(radius); dy <= radius; dy++) {
      for (let dx = -Math.ceil(radius); dx <= radius; dx++) {
        const ring = Math.round(Math.hypot(dx, dy));
        const [cx, cy] = [Math.round(x) + dx, Math.round(y) + dy];
        if (ring > radius || cx < 0 || cy < 0 || cx >= width || cy >= width || !inside[cy * width + cx]) continue;
        spots.push({ t: cy * width + cx, ring, angle: (Math.atan2(dy, dx) - from + 2 * TURN) % TURN });
      }
    }
    spots.sort((a, b) => (inwards ? b.ring - a.ring : a.ring - b.ring) || a.angle - b.angle);
    for (const { t } of spots) path.push(t);
  };
  /** Widens a thin line from its start to its end. It is all drawn first, so it strikes and then swells. */
  const swell = (path: number[], halfAt: (part: number) => number) => {
    if (!style.half) return;
    const thin = [...path];
    const drawn = new Set(thin);
    thin.forEach((t, k) => {
      const half = width * style.half * halfAt(k / thin.length);
      const around = Math.floor(half);
      for (let dy = -around; dy <= around; dy++) {
        for (let dx = -around; dx <= around; dx++) {
          const [x, y] = [xOf(t) + dx, yOf(t) + dy];
          const near = y * width + x;
          if (Math.hypot(dx, dy) > half || x < 0 || y < 0 || x >= width || y >= width || !inside[near] || drawn.has(near)) continue;
          drawn.add(near);
          path.push(near);
        }
      }
    });
  };
  /** Away from where it started, or anywhere at all in the beginning. */
  const outward = (t: number) => (Math.hypot(xOf(t) - sx, yOf(t) - sy) < 2 ? rng.range(0, TURN) : Math.atan2(yOf(t) - sy, xOf(t) - sx));

  /** A crooked bolt with a few shorter ones forking off. */
  const bolt = (path: number[], x: number, y: number, angle: number, length: number, forks: number) => {
    const corners: [number, number][] = [];
    for (let gone = 0; gone < length; ) {
      const part = rng.range(0.02, 0.05) * width;
      const turned = angle + rng.range(-0.9, 0.9);
      const [nx, ny] = [x + part * Math.cos(turned), y + part * Math.sin(turned)];
      line(path, x, y, nx, ny);
      corners.push([(x = nx), (y = ny)]);
      gone += part;
    }
    for (let k = 0; k < forks; k++) {
      const [fx, fy] = rng.pick(corners);
      bolt(path, fx, fy, angle + rng.sign() * rng.range(0.5, 1.1), length * rng.range(0.25, 0.5), 0);
    }
  };

  switch (id) {
    case "lightning":
      return ({ to }) => {
        const path: number[] = [];
        bolt(path, xOf(to), yOf(to), outward(to) + rng.range(-0.6, 0.6), width * rng.range(0.15, 0.45), 2);
        swell(path, (part) => 1 - 0.6 * part);
        return path;
      };

    case "bubbles":
      return ({ to }) => {
        const path: number[] = [];
        const radius = Math.max(2, width * rng.range(0.035, 0.1));
        const angle = outward(to) + rng.range(-1, 1);
        disc(path, xOf(to) + radius * Math.cos(angle), yOf(to) + radius * Math.sin(angle), radius, true, angle + Math.PI);
        return path;
      };

    case "rays": {
      let drawn = 0;
      const first = rng.range(0, TURN);
      return ({ to }) => {
        const path: number[] = [];
        const angle = drawn < style.firstBeams ? first + GOLDEN * drawn++ : outward(to);
        const from = drawn < style.firstBeams ? start : to;
        line(path, xOf(from), yOf(from), xOf(from) + 2 * width * Math.cos(angle), yOf(from) + 2 * width * Math.sin(angle));
        swell(path, (part) => 0.4 + 0.6 * part);
        return path;
      };
    }

    case "snake": {
      // A Hilbert curve: one line that winds through the whole board without ever crossing itself.
      const CELL = 3;
      const PART = 150;
      let cells = 2;
      while (cells * CELL < width) cells *= 2;
      const shift = Math.floor((width - cells * CELL) / 2);
      const curve = Array.from({ length: cells * cells }, (_, k) => hilbert(cells, k))
        .map(([x, y]) => [shift + CELL * x + 1, shift + CELL * y + 1])
        .filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < width && inside[y * width + x]);
      const away = ([x, y]: number[]) => Math.hypot(x - sx, y - sy);
      const home = curve.reduce((best, spot, k) => (away(spot) < away(curve[best]) ? k : best), 0);
      const way = rng.sign();
      let at = home;
      return () => {
        // It winds ahead in a thin line, then thickens on the way back.
        const part: number[][] = [];
        for (let k = 0; k < PART; k++) part.push(curve[(((at + way * k) % curve.length) + curve.length) % curve.length]);
        at += way * (PART - 1);
        const path: number[] = [];
        part.slice(1).forEach(([x, y], k) => line(path, part[k][0], part[k][1], x, y));
        for (const [x, y] of part.reverse()) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) dot(path, x + dx, y + dy);
        return path;
      };
    }

    case "swirl": {
      // One spiral that keeps getting wider. Each round of it is a thin arm first, which is then swept full.
      const band = Math.max(4, width * 0.1);
      const gap = band / style.arms;
      const middle = (width - 1) / 2;
      const way = rng.sign();
      let inner = 0;
      let angle = rng.range(0, TURN);
      return () => {
        const path: number[] = [];
        for (let r = inner; r < inner + band; ) {
          // Along the edge of the circle where it would leave.
          const [x, y] = [sx + r * Math.cos(angle) - middle, sy + r * Math.sin(angle) - middle];
          const shrink = Math.min(1, (middle - 0.5) / Math.hypot(x, y));
          dot(path, middle + x * shrink, middle + y * shrink);
          const turn = 0.7 / Math.max(1, r);
          angle += way * turn;
          r += (gap * turn) / TURN;
        }
        const rest = board.tiles
          .map((t) => ({ t, r: Math.hypot(xOf(t) - sx, yOf(t) - sy), a: (way * (Math.atan2(yOf(t) - sy, xOf(t) - sx) - angle) + 1e3 * TURN) % TURN }))
          .filter(({ r }) => r >= inner - 1 && r < inner + band);
        for (const { t } of rest.sort((a, b) => a.a - b.a)) path.push(t);
        inner = rest.length ? inner + band : 0;
        return path;
      };
    }

    case "rocket":
      return ({ rival }) => {
        const path: number[] = [];
        if (rival < 0) return path;
        // Launched from home in an arc, it goes off where it lands.
        const [x, y] = [xOf(rival), yOf(rival)];
        const bend = rng.sign() * rng.range(0.15, 0.4);
        const [bx, by] = [(sx + x) / 2 - (y - sy) * bend, (sy + y) / 2 + (x - sx) * bend];
        const steps = Math.ceil(2 * Math.hypot(x - sx, y - sy)) + 1;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          dot(path, (1 - t) ** 2 * sx + 2 * t * (1 - t) * bx + t * t * x, (1 - t) ** 2 * sy + 2 * t * (1 - t) * by + t * t * y);
        }
        disc(path, x, y, Math.max(2, width * rng.range(...style.blast)), false);
        return path;
      };
  }
}

/** Where step `k` of a Hilbert curve through a square of `size` by `size` cells is. */
function hilbert(size: number, k: number): [number, number] {
  let [x, y] = [0, 0];
  for (let s = 1; s < size; s *= 2) {
    const rx = 1 & (k >> 1);
    const ry = 1 & (k ^ rx);
    if (!ry) {
      if (rx) [x, y] = [s - 1 - x, s - 1 - y];
      [x, y] = [y, x];
    }
    x += s * rx;
    y += s * ry;
    k >>= 2;
  }
  return [x, y];
}

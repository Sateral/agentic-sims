import { maths, type Rng } from "@reels/core";
import type { Board } from "../board";
import type { Field, Fighter, Mind } from "./fighter";
import { openTiles } from "./walk";

/** What a fighter knows when it plans a stroke. */
export interface Sight {
  /** A tile it can paint now, next to its land. */
  to: number;
  /** A tile of the rival with the most land, or -1. */
  rival: number;
}

/** Plans a stroke: the tiles a pen goes over, in order. It passes over those that it cannot paint. */
export type Planner = (sight: Sight) => number[];

interface Pens {
  /** How many strokes it draws at the same time. More of them grow slower, as a turn is still one tile. */
  pens: number;
  /** How many tiles of rivals a stroke paints before it ends, as a share of the board's width. No limit if not given. */
  reach?: number;
}

interface Drawing extends Pens {
  /** Used instead when lines are thick. Each stroke then has more tiles, so there should be fewer that reach further. */
  thick?: Pens;
  /** Whether strokes fly over the land of rivals up to the `rival` tile, and leave a trail only where nobody owns any. */
  flies?: boolean;
  /** Called once for each battle. */
  plan: (canvas: Canvas) => Planner;
}

/** For fighters that draw shapes, and are recognised by them long before their name is read. */
export function draws({ flies = false, plan, ...thin }: Drawing): Pick<Fighter, "scatters" | "enter"> {
  return {
    scatters: true,
    enter(field: Field): Mind {
      const { board, isFree, isTarget } = field;
      const { pens, reach = Infinity } = (field.thick && thin.thick) || thin;
      const open = openTiles(field);
      const planner = plan(makeCanvas(board, field.start, field.ownLuck(), field.thick));
      /** What each pen still has to go over, how many tiles of rivals it may still paint, and until where it flies. */
      const strokes = Array.from({ length: pens }, () => ({ path: [] as number[], at: 0, reach: 0, flight: 0 }));
      let next = 0;

      /** The next tile of the strokes, or -1 if they lead nowhere right now. */
      const draw = (): number => {
        for (let tries = 0; tries < 2 * pens; tries++) {
          const pen = strokes[next];
          next = (next + 1) % pens;
          for (let planned = false; ; planned = true) {
            while (pen.at < pen.path.length) {
              const tile = pen.path[pen.at++];
              if (!isTarget(tile) || (!isFree(tile) && pen.at <= pen.flight)) continue;
              // Strokes get stuck in land that is taken. Otherwise they cut all of it to shreds, and nobody can follow it.
              if (!isFree(tile) && pen.reach-- <= 0) break;
              return tile;
            }
            if (planned) break;
            const to = open.anyTarget();
            if (to < 0) return -1;
            const rival = field.strongestTile();
            const path = planner({ to, rival });
            Object.assign(pen, { path, at: 0, reach: reach * board.width, flight: flies ? path.indexOf(rival) : 0 });
          }
        }
        return open.anyTarget();
      };

      return {
        add: open.add,
        choose() {
          const tile = draw();
          if (tile >= 0) return tile;
          const from = open.find("newest");
          return from < 0 ? -1 : field.rng.pick(field.targets(from));
        },
      };
    },
  };
}

export const TURN = Math.PI * 2;
/** Half the width of thick lines where they are widest, as a share of the board's width. */
const HALF = 0.0166;

export type Canvas = ReturnType<typeof makeCanvas>;

/** The board to draw on, in tiles, with the shapes that strokes are made of. Each adds its tiles to a path. */
function makeCanvas(board: Board, start: number, rng: Rng, thick: boolean) {
  const { width, columns, rows } = board;
  const inside = new Uint8Array(columns * rows);
  for (const t of board.tiles) inside[t] = 1;
  const xOf = (t: number) => t % columns;
  const yOf = (t: number) => Math.floor(t / columns);
  /** Where the fighter started. */
  const home = { x: xOf(start), y: yOf(start) };
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < columns && y < rows && inside[y * columns + x] === 1;

  /** The tile at a point, if there is one. */
  const dot = (path: number[], x: number, y: number) => {
    const [cx, cy] = [Math.round(x), Math.round(y)];
    const t = cy * columns + cx;
    if (has(cx, cy) && path[path.length - 1] !== t) path.push(t);
  };
  const line = (path: number[], x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(1, Math.ceil(maths.hypot(x1 - x0, y1 - y0) * 1.5));
    for (let k = 0; k <= steps; k++) dot(path, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
  };
  /**
   * Widens a line from its start to its end, if lines are thick; `halfAt` says how much at each part of it, from 0 to 1.
   * The thin line stays first in the path, so it strikes and then swells.
   */
  const swell = (path: number[], halfAt: (part: number) => number) => {
    if (!thick) return;
    const thin = [...path];
    const drawn = new Set(thin);
    thin.forEach((t, k) => {
      const half = width * HALF * halfAt(k / thin.length);
      const around = Math.floor(half);
      for (let dy = -around; dy <= around; dy++) {
        for (let dx = -around; dx <= around; dx++) {
          const [x, y] = [xOf(t) + dx, yOf(t) + dy];
          const near = y * columns + x;
          if (maths.hypot(dx, dy) > half || !has(x, y) || drawn.has(near)) continue;
          drawn.add(near);
          path.push(near);
        }
      }
    });
  };
  /** A disc, from its edge inwards or from its middle outwards, around the circle from `from`. */
  const disc = (path: number[], x: number, y: number, radius: number, inwards: boolean, from = 0) => {
    const spots: { t: number; ring: number; angle: number }[] = [];
    for (let dy = -Math.ceil(radius); dy <= radius; dy++) {
      for (let dx = -Math.ceil(radius); dx <= radius; dx++) {
        const ring = Math.round(maths.hypot(dx, dy));
        const [cx, cy] = [Math.round(x) + dx, Math.round(y) + dy];
        if (ring > radius || !has(cx, cy)) continue;
        spots.push({ t: cy * columns + cx, ring, angle: (maths.atan2(dy, dx) - from + 2 * TURN) % TURN });
      }
    }
    spots.sort((a, b) => (inwards ? b.ring - a.ring : a.ring - b.ring) || a.angle - b.angle);
    for (const { t } of spots) path.push(t);
  };
  /** The direction away from home, or anywhere at all in the beginning. */
  const outward = (t: number) => {
    const [dx, dy] = [xOf(t) - home.x, yOf(t) - home.y];
    return maths.hypot(dx, dy) < 2 ? rng.range(0, TURN) : maths.atan2(dy, dx);
  };
  return { board, width, rng, thick, home, xOf, yOf, has, dot, line, swell, disc, outward };
}

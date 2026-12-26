/** The wall around the circle, in videos where it breaks: how it cracks, lets the light of the fighters through, and bursts. */
import { maths, scatter } from "@reels/core";
import { clamp, drawSparks, easeOut, makeLights, mix, ramp, smooth, type Layer, type Pixi, type Shape } from "@reels/drawing";
import { CRACKS, PARTS, type Crack } from "./breakout";

/** Pixels between the outermost tiles and the wall, and how thick that is. */
const SPACE = 3;
const THICK = 15;
/** Points around the wall. */
const AROUND = 120;
/** Pieces it bursts into, and the seconds until all of them are gone. */
const PIECES = 90;
const GONE = 1.6;
/** Seconds a crack takes to run on. */
const RUNS = 0.16;

interface Look {
  dark: boolean;
  paper: number;
  ink: number;
  /** Pixels per circle radius. */
  radius: number;
}

/** How far the wall is cracked: 0 is whole, 1 is about to burst. Every crack runs quickly and then waits for the next. */
const crackedAt = (time: number) => CRACKS.reduce((sum, at) => sum + easeOut((time - at) / RUNS), 0) / CRACKS.length;

/**
 * Draws the wall into `ground`, which shakes with the circle, and what flies off it into `sky`; the middle of the circle is at
 * 0, 0 in both. `time` is in seconds since it burst and negative before, or null while there is nothing to see yet. `colorAt`
 * says whose land is next to the wall in some direction.
 */
export function makeWall(pixi: Pixi, ground: Layer, sky: Layer, cracks: Crack[], { dark, paper, ink, radius: R }: Look) {
  const stone = mix(paper, ink, dark ? 0.34 : 0.6);
  const edge = mix(paper, ink, dark ? 0.62 : 0.85);
  const glow = makeLights(pixi, ground, dark);
  const lines = new pixi.Graphics();
  const ring = new pixi.Graphics();
  ground.addChild(lines, ring);
  const pieces = new pixi.Graphics();
  const wave = new pixi.Graphics();
  sky.addChild(wave, pieces);
  const sparks = makeLights(pixi, sky, dark);
  const middle = R + SPACE + THICK / 2;

  /** Part of a crack, up to a share of its length. */
  const trace = (g: Shape, points: { x: number; y: number }[], share: number) => {
    const far = share * (points.length - 1);
    g.moveTo(points[0].x * R, points[0].y * R);
    for (let i = 1; i < points.length && i - 1 < far; i++) {
      const [a, b, part] = [points[i - 1], points[i], Math.min(1, far - i + 1)];
      g.lineTo((a.x + (b.x - a.x) * part) * R, (a.y + (b.y - a.y) * part) * R);
    }
  };

  const drawCracks = (cracked: number, time: number, fade: number, colorAt: (angle: number) => number) => {
    for (const { angle, points, forks } of cracks) {
      const color = colorAt(angle);
      for (const [width, paint, alpha] of [[17, color, 0.22], [8, color, 0.8], [3, mix(color, ink, 0.6), 1]]) {
        trace(lines, points, cracked);
        for (const fork of forks) {
          const share = clamp((cracked * PARTS - fork.from) / 3);
          if (share > 0) trace(lines, fork.points, share);
        }
        lines.stroke({ width: width * (0.55 + 0.45 * cracked), color: paint, alpha: alpha * fade, join: "round", cap: "round" });
      }
      const pulse = 1 + 0.12 * maths.sin(time * 40 + angle * 7);
      glow.add({ x: middle * maths.cos(angle), y: middle * maths.sin(angle), size: R * (0.16 + 0.5 * cracked) * pulse, color, alpha: (0.25 + 0.55 * cracked) * fade });
    }
  };

  /** The wall bulges and trembles more and more, before it gives in. */
  const drawRing = (cracked: number, time: number) => {
    const points: number[] = [];
    for (let k = 0; k < AROUND; k++) {
      const angle = (k / AROUND) * Math.PI * 2;
      const out = middle + 9 * cracked ** 2 * (0.6 + scatter(k, 9)) + 3.5 * cracked * maths.sin(time * 70 + 40 * scatter(k, 10));
      points.push(out * maths.cos(angle), out * maths.sin(angle));
    }
    ring.poly(points).stroke({ width: THICK, color: stone, join: "round" });
    ring.poly(points).stroke({ width: 3, color: edge, alpha: 0.7, join: "round" });
  };

  const drawPieces = (time: number, colorAt: (angle: number) => number) => {
    for (let k = 0; k < PIECES; k++) {
      const [a, b, c] = [scatter(k, 11), scatter(k, 12), scatter(k, 13)];
      const angle = ((k + a) / PIECES) * Math.PI * 2;
      const way = angle + (b - 0.5) * 0.9;
      const far = (R * (0.9 + 2.6 * c) * (1 - maths.exp(-2.6 * time))) / 1.6;
      const [x, y] = [middle * maths.cos(angle) + far * maths.cos(way), middle * maths.sin(angle) + far * maths.sin(way) + 700 * time * time];
      const left = 1 - smooth(ramp(time, 0.55 + 0.5 * a, GONE));
      if (left <= 0) continue;
      const size = R * (0.03 + 0.055 * b) * left;
      const turned = angle + (c - 0.5) * 26 * time;
      const corners = [0, 1, 2, 3].flatMap((i) => {
        const at = turned + (i * Math.PI) / 2 + 0.5 * (scatter(k * 4 + i, 14) - 0.5);
        const reach = size * (i % 2 ? 1.25 : 0.7) * (0.7 + 0.6 * scatter(k * 4 + i, 15));
        return [x + reach * maths.cos(at), y + reach * maths.sin(at)];
      });
      // Hot from the light that was behind it, then stone again.
      pieces.poly(corners).fill({ color: mix(mix(colorAt(angle), ink, 0.35), stone, ramp(time, 0.1, 0.6)) }).stroke({ width: 4, color: mix(paper, 0, 0.4), join: "round" });
    }
  };

  return (time: number | null, colorAt: (angle: number) => number) => {
    for (const g of [lines, ring, pieces, wave]) g.clear();
    glow.clear();
    sparks.clear();
    if (time === null || time < 0) {
      const cracked = time === null ? 0 : crackedAt(time);
      if (cracked > 0) drawCracks(cracked, time!, 1, colorAt);
      drawRing(cracked, time ?? 0);
      return;
    }
    if (time > GONE) return;
    // The cracks glow on for a moment, while the new land comes up from under them.
    const fade = 1 - ramp(time, 0.05, 0.45);
    if (fade > 0) drawCracks(1, time, fade, colorAt);
    for (const [late, width] of [[0, 46], [0.09, 22]]) {
      const t = ramp(time, late, late + 0.75);
      if (t > 0 && t < 1) wave.circle(0, 0, middle * (1 + 1.5 * easeOut(t))).stroke({ width: width * (1 - t), color: ink, alpha: 0.5 * (1 - t) });
    }
    drawPieces(time, colorAt);
    for (let k = 0; k < cracks.length; k += 2) {
      const { angle } = cracks[k];
      drawSparks(sparks, { x: middle * maths.cos(angle), y: middle * maths.sin(angle), r: 6 }, time, {
        count: 12, life: 1.1, speed: R * 6, colors: [colorAt(angle), mix(colorAt(angle), ink, 0.5)], angle, spread: 0.6, salt: 500 + k * 9, fall: 700,
      });
    }
  };
}

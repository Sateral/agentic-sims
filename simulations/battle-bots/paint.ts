/**
 * One way of painting everything: flat colour in three tones with hard edges, light from above, and a dark outline.
 * No gradients. A shape has to be recognisable from its outline alone; detail only comes on top of that.
 */
type Pen = CanvasRenderingContext2D;

/** Where the light falls, the colour itself, and where the light does not reach. */
export interface Tones {
  light: string;
  base: string;
  shade: string;
}

export const INK = "#07080b";
export const STEEL: Tones = { light: "#f1f4f8", base: "#b9c1ce", shade: "#7d8798" };
export const IRON: Tones = { light: "#8893a6", base: "#596274", shade: "#3a4150" };
export const RED: Tones = { light: "#ff8d74", base: "#ee3d30", shade: "#a81f22" };
export const ORANGE: Tones = { light: "#ffb866", base: "#f2792b", shade: "#b34a18" };
export const BRASS: Tones = { light: "#ffe79a", base: "#f4bb3a", shade: "#b87a1c" };
export const COAL: Tones = { light: "#4d5566", base: "#2f3542", shade: "#1e222c" };

export const css = (color: number, alpha = 1) => `rgba(${color >> 16},${(color >> 8) & 255},${color & 255},${alpha})`;

/** Straight lines through these points, closed. */
export function polygon(...points: [number, number][]): Path2D {
  const path = new Path2D();
  for (const [x, y] of points) path.lineTo(x, y);
  path.closePath();
  return path;
}

export function box(x: number, y: number, width: number, height: number, corner: number | number[] = 6): Path2D {
  const path = new Path2D();
  path.roundRect(x, y, width, height, corner);
  return path;
}

export function disc(x: number, y: number, radius: number): Path2D {
  const path = new Path2D();
  path.arc(x, y, radius, 0, 2 * Math.PI);
  return path;
}

/** Fills a shape with its colour, then lays light and shade on it, cut off at its edge. `ink` is the width of the outline around it. */
export function solid(pen: Pen, shape: Path2D, tones: Tones, { light, shade, ink = 6 }: { light?: Path2D; shade?: Path2D; ink?: number } = {}): void {
  if (ink) {
    pen.lineJoin = "round";
    pen.lineWidth = 2 * ink;
    pen.strokeStyle = INK;
    pen.stroke(shape);
  }
  pen.fillStyle = tones.base;
  pen.fill(shape);
  pen.save();
  pen.clip(shape);
  if (shade) {
    pen.fillStyle = tones.shade;
    pen.fill(shade);
  }
  if (light) {
    pen.fillStyle = tones.light;
    pen.fill(light);
  }
  pen.restore();
}

/** A box or a lying cylinder: light along the top, shade along the bottom. */
export function block(pen: Pen, x: number, y: number, width: number, height: number, tones: Tones, { corner = 6, ink = 6, lit = 0.2, dark = 0.34 }: { corner?: number | number[]; ink?: number; lit?: number; dark?: number } = {}): void {
  solid(pen, box(x, y, width, height, corner), tones, {
    ink,
    light: lit ? box(x, y, width, height * lit, 0) : undefined,
    shade: dark ? box(x, y + height * (1 - dark), width, height * dark, 0) : undefined,
  });
}

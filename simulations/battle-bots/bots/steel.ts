/** Painting metal, shared by the bots and their weapons. */
type Pen = CanvasRenderingContext2D;

export const css = (color: number, alpha = 1) => `rgba(${color >> 16},${(color >> 8) & 255},${color & 255},${alpha})`;

/** Polished steel, lit from above, between two heights. */
export function polished(pen: Pen, top: number, bottom: number): CanvasGradient {
  return shades(pen, top, bottom, ["#f4f6fa", "#aab0bb", "#565b66", "#c3c8d1"]);
}

/** Dark gunmetal, lit from above. */
export function gunmetal(pen: Pen, top: number, bottom: number): CanvasGradient {
  return shades(pen, top, bottom, ["#989ea9", "#363940", "#121316"]);
}

export function shades(pen: Pen, top: number, bottom: number, colors: string[]): CanvasGradient {
  const fill = pen.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

/** Straight lines through these points, closed and filled. */
export function plate(pen: Pen, points: [number, number][], fill: string | CanvasGradient): void {
  pen.beginPath();
  for (const [x, y] of points) pen.lineTo(x, y);
  pen.closePath();
  pen.fillStyle = fill;
  pen.fill();
}

export function bar(pen: Pen, x: number, y: number, width: number, height: number, fill: string | CanvasGradient, corner = 6): void {
  pen.beginPath();
  pen.roundRect(x, y, width, height, corner);
  pen.fillStyle = fill;
  pen.fill();
}

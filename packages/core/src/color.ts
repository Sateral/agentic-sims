import type { Look } from "./look";

/** Hue ranges, in degrees, that work as backgrounds: violet to brick red, and green to teal. */
const HUES = [
  [290, 392],
  [145, 238],
] as const;

/**
 * A background colour that changes slowly over a video. `start` (0..1) picks a
 * range and a place in it; the colour then drifts back and forth, crossing most
 * of the range in 20 seconds. Brightness never changes, so white text and light
 * shapes stay readable. Pure blue looks harsh on a phone and dark yellow looks muddy,
 * so neither is in range. The dark look keeps only a hint of the hue.
 */
export function driftingColor(start: number, time: number, look: Look = "bright"): number {
  const [from, to] = HUES[start < 0.5 ? 0 : 1];
  const swing = ((start * 4) % 2) + time * 0.04;
  const place = 1 - Math.abs((swing % 2) - 1);
  const hue = ((from + (to - from) * place) * Math.PI) / 180;
  const [L, chroma] = look === "dark" ? [0.185, 0.008] : [0.45, 0.13];
  const [a, b] = [chroma * Math.cos(hue), chroma * Math.sin(hue)];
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

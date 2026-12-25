import type { Look } from "@reels/core";
import { clamp } from "./ease";

/** Text and highlights on a dark background. Pure white glares there. */
export const CHALK = 0xf2f1ee;
/** How much of its colour something keeps on a dark background once nothing happens to it any more. */
export const DIM = 0.42;

/** `t` of colour b over a. */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

/** From cold to as hot as it gets. Never white, so that a lot of it does not glare. */
const HEAT = [0x3a1a16, 0x8c2218, 0xe23d1c, 0xff7a1f, 0xffb52e, 0xffe27a];
export function heatColor(heat: number): number {
  const at = clamp(heat) * (HEAT.length - 1);
  const low = Math.min(HEAT.length - 2, Math.floor(at));
  return mix(HEAT[low], HEAT[low + 1], at - low);
}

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

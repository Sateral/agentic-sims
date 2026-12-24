import type { SimEvent, SoundCue } from "@reels/core";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);

/** A marble hits a post. Later marbles are a little softer, so the first one keeps the lead. */
export function note(ev: SimEvent): SoundCue {
  return {
    preset: "marimba",
    note: num(ev, "pitch"),
    gain: 0.3 - 0.035 * num(ev, "marble"),
    pan: (num(ev, "x") - 540) / 900,
    reverb: 0.3,
  };
}

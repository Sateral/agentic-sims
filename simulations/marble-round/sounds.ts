import type { SimEvent, SoundCue } from "@reels/core";
import { either, member } from "@reels/tunes";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);

/** A marble hits a post. Later marbles are a little softer, so the first one keeps the lead. */
export const note = either(calmNote, (ev, band) => [
  { ...member(band, num(ev, "marble"), num(ev, "pitch"), 0.22), gain: 0.34 - 0.03 * num(ev, "marble"), pan: (num(ev, "x") - 540) / 900, reverb: 0.2 },
]);

function calmNote(ev: SimEvent): SoundCue {
  return {
    preset: "marimba",
    note: num(ev, "pitch"),
    gain: 0.3 - 0.035 * num(ev, "marble"),
    pan: (num(ev, "x") - 540) / 900,
    reverb: 0.3,
  };
}

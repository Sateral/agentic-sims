import type { SimEvent, SoundCue } from "@reels/core";
export { chord, run } from "../marble-round/sounds";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);
const panOf = (ev: SimEvent) => (num(ev, "x") - 540) / 900;

/** The marble in front plays the melody; the others stay softer underneath. */
export function note(ev: SimEvent): SoundCue {
  return ev.data?.lead
    ? { preset: "marimba", note: num(ev, "pitch"), gain: 0.32, pan: panOf(ev) * 0.5, reverb: 0.3 }
    : { preset: "marimba", note: num(ev, "pitch"), gain: 0.12, pan: panOf(ev), reverb: 0.3 };
}

export function out(ev: SimEvent): SoundCue[] {
  return [
    { preset: "shatter", gain: 0.2, pan: panOf(ev), reverb: 0.4 },
    { preset: "kick", gain: 0.6 },
    { preset: "bass", note: num(ev, "bass") - 12, gain: 0.35, reverb: 0.4 },
  ];
}

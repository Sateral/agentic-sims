import type { SimEvent, SoundCue } from "@reels/core";
import { either, flop, member } from "@reels/tunes";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);
const panOf = (ev: SimEvent) => (num(ev, "x") - 540) / 900;

/** The marble in front plays the melody; the others stay softer underneath. Harder hits are louder. */
export const note = either(calmNote, (ev, band) => {
  // Every marble has its own voice, so a new leader can be heard.
  const force = 0.6 + 0.4 * num(ev, "force");
  const marble = num(ev, "marble");
  if (!ev.data?.lead) return [{ preset: "wood", note: num(ev, "pitch") + 12, gain: 0.1 * force, pan: panOf(ev) }];
  const cues: SoundCue[] = [{ ...member(band, marble, num(ev, "pitch"), 0.2), gain: 0.42 * force, pan: panOf(ev) * 0.5, reverb: 0.15, music: true }];
  if (num(ev, "knockedOut") >= 1) cues.push({ preset: "tuba", note: num(ev, "pitch") - 24, seconds: 0.12, gain: 0.16 * force });
  if (num(ev, "knockedOut") >= 2) cues.push({ preset: "kick", gain: 0.3 * force });
  return cues;
});

function calmNote(ev: SimEvent): SoundCue[] {
  const pitch = num(ev, "pitch");
  const force = 0.55 + 0.45 * num(ev, "force");
  if (!ev.data?.lead) return [{ preset: "marimba", note: pitch, gain: 0.1 * force, pan: panOf(ev), reverb: 0.3 }];
  const cues: SoundCue[] = [{ preset: "marimba", note: pitch, gain: 0.34 * force, pan: panOf(ev) * 0.5, reverb: 0.3 }];
  // Every knockout adds a layer to the melody, so the music builds as the field shrinks.
  if (num(ev, "knockedOut") >= 1) cues.push({ preset: "keys", note: pitch - 12, gain: 0.14 * force, reverb: 0.3 });
  if (num(ev, "knockedOut") >= 2) cues.push({ preset: "kick", gain: 0.3 * force });
  return cues;
}

/** Two marbles knock together. */
export function clack(ev: SimEvent): SoundCue {
  return { preset: "snap", gain: 0.12 * num(ev, "force"), pan: panOf(ev) };
}

export const out = either(calmOut, (ev, band) => [{ preset: "shatter", gain: 0.16, pan: panOf(ev) }, ...flop(band, 62, false)]);

function calmOut(ev: SimEvent): SoundCue[] {
  return [
    { preset: "shatter", gain: 0.2, pan: panOf(ev), reverb: 0.4 },
    { preset: "kick", gain: 0.6 },
    { preset: "bass", note: num(ev, "bass") - 12, gain: 0.35, reverb: 0.4 },
  ];
}

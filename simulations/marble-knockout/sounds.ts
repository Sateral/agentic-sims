import type { SimEvent, SoundCue } from "@reels/core";
import { either } from "@reels/tunes";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);
const panOf = (ev: SimEvent) => (num(ev, "x") - 540) / 900;

/** The marble in front plays the melody; the others stay softer underneath. Harder hits are louder. */
export const note = either(calmNote, (ev, band) => {
  // Every marble has its own voice, so a new leader can be heard.
  const force = 0.6 + 0.4 * num(ev, "force");
  const marble = num(ev, "marble");
  if (!ev.data?.lead) return [{ preset: "wood", note: num(ev, "pitch") + 12, gain: 0.1 * force, pan: panOf(ev) }];
  const cues: SoundCue[] = [{ ...band.member(marble, num(ev, "pitch"), 0.2), gain: 0.42 * force, pan: panOf(ev) * 0.5, reverb: 0.15, music: true }];
  if (num(ev, "knockedOut") >= 1) cues.push({ ...band.member(1, num(ev, "pitch"), 0.12), gain: 0.16 * force });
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

export const out = either(calmOut, (ev, band, _index, { transpose }) => [
  { preset: "shatter", gain: 0.16, pan: panOf(ev) },
  ...band.flop(Number(transpose), false),
]);

function calmOut(ev: SimEvent): SoundCue[] {
  return [
    { preset: "shatter", gain: 0.2, pan: panOf(ev), reverb: 0.4 },
    { preset: "kick", gain: 0.6 },
    { preset: "bass", note: num(ev, "bass") - 12, gain: 0.35, reverb: 0.4 },
  ];
}

/** A marble drops into a seat. */
export const seat = either(calmSeat, (ev, band) => {
  // Two quick notes in the marble's own voice, going up: "ta-da!"
  const marble = num(ev, "marble");
  const pitch = num(ev, "pitch") - 12;
  const pan = panOf(ev) * 0.5;
  return [
    { ...band.member(marble, pitch, 0.12), gain: 0.34, pan, reverb: 0.15 },
    { ...band.member(marble, pitch + 12, 0.35), gain: 0.4, pan, reverb: 0.2, delay: 0.14 },
    { preset: "kick", gain: 0.35 },
  ];
});

/** Each seat sounds higher, so you hear them run out. */
function calmSeat(ev: SimEvent): SoundCue[] {
  return [
    { preset: "chime", note: num(ev, "pitch"), gain: 0.22, pan: panOf(ev), reverb: 0.3 },
    { preset: "kick", gain: 0.35 },
  ];
}

/** The seats let go, like a trapdoor on a spring. */
export const open = either(calmOpen, (ev) => [
  { preset: "boing", note: num(ev, "bass") + 12, gain: 0.32, reverb: 0.15 },
  { preset: "whoosh", gain: 0.12 },
]);

function calmOpen(ev: SimEvent): SoundCue[] {
  return [
    { preset: "whoosh", gain: 0.3, reverb: 0.3 },
    { preset: "bass", note: num(ev, "bass"), gain: 0.3, reverb: 0.3 },
  ];
}

/** A heartbeat while the teeth come down, louder the closer they are. Silly music makes it a clock: tick, tock. */
export const beat = either(calmBeat, (ev, _band, index) => [
  calmBeat(ev),
  { preset: "wood", note: index % 2 ? 72 : 79, gain: 0.14 + 0.16 * num(ev, "near") },
]);

function calmBeat(ev: SimEvent): SoundCue {
  return { preset: "kick", gain: 0.16 + 0.24 * num(ev, "near") };
}

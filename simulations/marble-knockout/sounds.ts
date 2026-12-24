import type { SimEvent, SoundCue } from "@reels/core";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);
const panOf = (ev: SimEvent) => (num(ev, "x") - 540) / 900;

/** The marble in front plays the melody; the others stay softer underneath. Harder hits are louder. */
export function note(ev: SimEvent): SoundCue[] {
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

export function out(ev: SimEvent): SoundCue[] {
  return [
    { preset: "shatter", gain: 0.2, pan: panOf(ev), reverb: 0.4 },
    { preset: "kick", gain: 0.6 },
    { preset: "bass", note: num(ev, "bass") - 12, gain: 0.35, reverb: 0.4 },
  ];
}

/** A marble drops into a seat. Each one sounds higher, so you hear them run out. */
export function seat(ev: SimEvent): SoundCue[] {
  return [
    { preset: "chime", note: num(ev, "pitch"), gain: 0.22, pan: panOf(ev), reverb: 0.3 },
    { preset: "kick", gain: 0.35 },
  ];
}

/** The seats let go. */
export function open(ev: SimEvent): SoundCue[] {
  return [
    { preset: "whoosh", gain: 0.3, reverb: 0.3 },
    { preset: "bass", note: num(ev, "bass"), gain: 0.3, reverb: 0.3 },
  ];
}

/** A heartbeat while the teeth come down, louder the closer they are. */
export function beat(ev: SimEvent): SoundCue {
  return { preset: "kick", gain: 0.16 + 0.24 * num(ev, "near") };
}

import type { SimEvent, SoundCue } from "@reels/core";
import { either, member } from "./silly";

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);

const padOf = (ev: SimEvent) => String(ev.data?.pad ?? "").split(",").map(Number);

/** Quiet chord and bass underneath. */
export const chord = either(calmChord, (ev, band) => [
  { ...member(band, 1, num(ev, "bass") + 24, 0.3), gain: 0.3, music: true },
  ...padOf(ev).map((note, i): SoundCue => ({
    ...(band === "cats" ? { preset: "pluck", note } : band === "kazoo" ? { preset: "accordion", note, seconds: 0.25 } : { preset: "voice", say: "ooh", note, seconds: Math.min(1.6, num(ev, "seconds")) }),
    gain: 0.09, pan: (i - 1) * 0.5, reverb: 0.25, music: true,
  })),
]);

function calmChord(ev: SimEvent): SoundCue[] {
  const pad = padOf(ev);
  // Pads ring for over two seconds, so quickly changing chords get a shorter sound.
  const long = num(ev, "seconds") >= 1.5;
  return [
    { preset: "bass", note: num(ev, "bass"), gain: 0.24 },
    ...pad.map((n, i): SoundCue => ({ preset: long ? "pad" : "keys", note: n, gain: 0.07, pan: (i - 1) * 0.4, reverb: 0.3 })),
  ];
}

/** The rising run that closes the video; its last note rings out as a chord. */
export const run = either(calmRun, (ev, band, i) => {
  const pitch = num(ev, "pitch");
  if (!ev.data?.last) return [{ ...member(band, i, pitch, 0.12), gain: 0.32, reverb: 0.2 }];
  return [
    ...[0, -5, -12].map((d, k): SoundCue => ({ ...member(band, 0, pitch + d, 0.9), gain: 0.24, pan: (k - 1) * 0.4, reverb: 0.3 })),
    { preset: "splash", gain: 0.22 },
    { preset: "honk", note: 60, gain: 0.4, delay: 0.95 },
  ];
});

function calmRun(ev: SimEvent): SoundCue[] {
  const pitch = num(ev, "pitch");
  const cues: SoundCue[] = [{ preset: "marimba", note: pitch, gain: 0.26, reverb: 0.5 }];
  if (ev.data?.last) cues.push(...[0, -5, -12].map((d): SoundCue => ({ preset: "keys", note: pitch + d, gain: 0.14, reverb: 0.7 })));
  return cues;
}

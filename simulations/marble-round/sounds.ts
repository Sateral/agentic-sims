import { type SimEvent, type SoundCue } from "@reels/core";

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

/** Quiet chord and bass underneath. */
export function chord(ev: SimEvent): SoundCue[] {
  const pad = String(ev.data?.pad ?? "").split(",").map(Number);
  // Pads ring for over two seconds, so quickly changing chords get a shorter sound.
  const long = num(ev, "seconds") >= 1.5;
  return [
    { preset: "bass", note: num(ev, "bass"), gain: 0.24 },
    ...pad.map((n, i): SoundCue => ({ preset: long ? "pad" : "keys", note: n, gain: 0.07, pan: (i - 1) * 0.4, reverb: 0.3 })),
  ];
}

/** The rising run that closes the video; its last note rings out as a chord. */
export function run(ev: SimEvent): SoundCue[] {
  const pitch = num(ev, "pitch");
  const cues: SoundCue[] = [{ preset: "marimba", note: pitch, gain: 0.26, reverb: 0.5 }];
  if (ev.data?.last) cues.push(...[0, -5, -12].map((d): SoundCue => ({ preset: "keys", note: pitch + d, gain: 0.14, reverb: 0.7 })));
  return cues;
}

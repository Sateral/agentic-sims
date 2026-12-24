import { track, type SimEvent, type SoundCue } from "@reels/core";

/** Someone takes the lead: two quick chord notes from that fighter's side. */
export function lead(ev: SimEvent): SoundCue[] {
  const chord = track.chordAt(track.songOf(ev), track.pulseOf(ev)).notes;
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: Number(ev.data?.pan ?? 0), reverb: 0.5 }));
}

/** The paw hits the board. */
export function swat(ev: SimEvent): SoundCue[] {
  return [
    { preset: "whoosh", gain: 0.45, pan: Number(ev.data?.pan ?? 0) },
    { preset: "kick", gain: 0.7, reverb: 0.2 },
  ];
}

/** Tiles clatter off, down the chord that is playing. */
export function clatter(ev: SimEvent, i: number): SoundCue[] {
  const { notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  const step = notes.length * 2 - 1 - (i % (notes.length * 2));
  return [{ preset: "marimba", note: notes[step % notes.length] + 12 * (1 + Math.floor(step / notes.length)), gain: 0.13, pan: Number(ev.data?.pan ?? 0), reverb: 0.3 }];
}

/** A fighter goes out: a thump and a falling sweep. The last one also gets a bright chord for the winner. */
export function out(ev: SimEvent): SoundCue[] {
  const { root, notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  const cues: SoundCue[] = [
    { preset: "kick", gain: 0.6, reverb: 0.3 },
    { preset: "bass", note: root, gain: 0.3 },
    { preset: "whoosh", gain: 0.3, reverb: 0.3 },
  ];
  if (Number(ev.data?.left ?? 2) === 1) {
    for (const note of [...notes, notes[0] + 12, notes[2] + 12]) cues.push({ preset: "keys", note: note + 12, gain: 0.12, reverb: 0.7 });
  }
  return cues;
}

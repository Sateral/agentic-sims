import { track, type SimEvent, type SoundCue } from "@reels/core";

const PAN = [-0.45, 0.45];

/** A racer takes the lead: two quick chord notes from that racer's side. */
export function lead(ev: SimEvent): SoundCue[] {
  const racer = Number(ev.data?.racer ?? 0);
  const chord = track.chordAt(track.songOf(ev), track.pulseOf(ev)).notes;
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: PAN[racer], reverb: 0.5 }));
}

/** A racer gets out: a full chord for the winner, smaller ones for the rest. */
export function found(ev: SimEvent): SoundCue[] {
  const won = Number(ev.data?.place ?? 1) === 1;
  const racer = Number(ev.data?.racer ?? 0);
  const chord = track.chordAt(track.songOf(ev), track.pulseOf(ev)).notes;
  const notes = won ? [...chord.map((n) => n + 12), chord[0] + 24, chord[2] + 24] : chord.map((n) => n + 12);
  const cues: SoundCue[] = notes.map((note) => ({
    preset: "keys", note, gain: won ? 0.12 : 0.09, pan: PAN[racer] * 0.6, reverb: 0.7,
  }));
  if (won) cues.push({ preset: "kick", gain: 0.36 }, { preset: "chime", note: chord[0] + 24, gain: 0.05, reverb: 0.6 });
  return cues;
}

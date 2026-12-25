/** What the battle itself sounds like. Weapons bring their own sounds. */
import { track, type SimEvent, type SoundCue } from "@reels/core";
import { either, keyOf } from "@reels/tunes";

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

/** Someone takes the lead: two quick chord notes from that fighter's side. */
export const lead = either(calmLead, (ev, band) => band.lead(keyOf(ev, band), panOf(ev)));

function calmLead(ev: SimEvent): SoundCue[] {
  const chord = track.chordAt(track.songOf(ev), track.pulseOf(ev)).notes;
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: Number(ev.data?.pan ?? 0), reverb: 0.5 }));
}

/** Tiles clatter off: down the chord that is playing, or like wooden blocks when a band plays in another key. */
export const clatter = either(calmClatter, (ev, _band, i) => [{ preset: "wood", note: 88 - 3 * (i % 6), gain: 0.2, pan: panOf(ev), reverb: 0.2 }]);

function calmClatter(ev: SimEvent, i: number): SoundCue[] {
  const { notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  const step = notes.length * 2 - 1 - (i % (notes.length * 2));
  return [{ preset: "marimba", note: notes[step % notes.length] + 12 * (1 + Math.floor(step / notes.length)), gain: 0.13, pan: Number(ev.data?.pan ?? 0), reverb: 0.3 }];
}

/** A fighter goes out: a thump and a falling sweep. The last one also gets a bright chord for the winner. */
export const out = either(calmOut, (ev, band) => band.flop(keyOf(ev, band), Number(ev.data?.left ?? 2) === 1));

function calmOut(ev: SimEvent): SoundCue[] {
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

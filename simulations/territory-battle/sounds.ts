/** What the battle itself sounds like. Weapons bring their own sounds. */
import { track, type SimEvent, type SoundCue } from "@reels/core";
import { either, flop } from "@reels/tunes";

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

/** Someone takes the lead: two quick chord notes from that fighter's side. */
export const lead = either(calmLead, (ev) => [{ preset: "slide", note: 88, seconds: 0.22, gain: 0.2, pan: panOf(ev), reverb: 0.2 }]);

function calmLead(ev: SimEvent): SoundCue[] {
  const chord = track.chordAt(track.songOf(ev), track.pulseOf(ev)).notes;
  return [chord[1], chord[2]].map((note) => ({ preset: "keys", note: note + 12, gain: 0.17, pan: Number(ev.data?.pan ?? 0), reverb: 0.5 }));
}

/** Someone goes on a rampage: something winds up on that fighter's side, and four notes run up the chord. */
export const rampage = either(calmRampage, (ev) => [{ preset: "boing", note: 74, seconds: 0.4, gain: 0.22, pan: panOf(ev), reverb: 0.15 }, ...calmRampage(ev)]);

function calmRampage(ev: SimEvent): SoundCue[] {
  const { notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  const run = [notes[0], notes[1], notes[2], notes[0] + 12].map((note, k): SoundCue => ({ preset: "pluck", note: note + 12, delay: (k * track.BEAT) / 8, gain: 0.16, pan: panOf(ev), reverb: 0.3 }));
  return [{ preset: "whoosh", gain: 0.16, pan: panOf(ev), reverb: 0.2 }, ...run];
}

/** Tiles clatter off, down the chord that is playing. */
export function clatter(ev: SimEvent, i: number): SoundCue[] {
  const { notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  const step = notes.length * 2 - 1 - (i % (notes.length * 2));
  return [{ preset: "marimba", note: notes[step % notes.length] + 12 * (1 + Math.floor(step / notes.length)), gain: 0.13, pan: Number(ev.data?.pan ?? 0), reverb: 0.3 }];
}

/** The winner breaks out of the circle: a deep blow, something pouring out, and its chord as wide as it goes. */
export function flood(ev: SimEvent): SoundCue[] {
  const { root, notes } = track.chordAt(track.songOf(ev), track.pulseOf(ev));
  return [
    { preset: "boom", note: 40, seconds: 0.9, gain: 0.4, reverb: 0.3 },
    { preset: "splash", gain: 0.25, reverb: 0.3 },
    { preset: "bass", note: root, gain: 0.3 },
    ...[...notes, notes[0] + 12, notes[1] + 12].map((note, k): SoundCue => ({ preset: "keys", note: note + 12, delay: 0.06 * k, gain: 0.13, reverb: 0.7 })),
  ];
}

/** A fighter goes out: a thump and a falling sweep. The last one also gets a bright chord for the winner. */
export const out = either(calmOut, (ev, band) => flop(band, 62, Number(ev.data?.left ?? 2) === 1));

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

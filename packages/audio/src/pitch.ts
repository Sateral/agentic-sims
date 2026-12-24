export const SAMPLE_RATE = 48000;

/** Frequency of a MIDI note number; 69 is the A of 440 Hz. */
export const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

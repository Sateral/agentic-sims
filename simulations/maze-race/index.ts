import { defineSimulation, type SoundCue } from "@reels/core";
import { init, isFinished, params, step, vary } from "./logic";
import { view } from "./view";

// Each racer plays from its own side of the stereo field, matching its panel.
const PAN = [-0.55, 0.55, -0.55, 0.55];
// A pentatonic ladder: the closer the leader gets to the exit, the higher and faster the beat.
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
// A pluck when a racer takes the lead, one note per racer so you learn who it is by ear.
const LEAD_NOTES = [67, 71, 74, 79];

export default defineSimulation({
  id: "maze-race",
  name: "Maze race",
  description: "BFS, DFS, A* and Greedy search race through the same maze, one tile per tick.",
  params,
  vary,
  video: { maxSeconds: 59, tailSeconds: 3 },
  init,
  step,
  isFinished,
  view,
  hooks: [
    "Which algorithm escapes the maze first?",
    "BFS vs DFS vs A* vs Greedy",
    "Pick a winner before it starts",
    "Same maze. 4 algorithms. Who wins?",
  ],
  sounds: {
    count: (): SoundCue => ({ preset: "pop", note: 72, gain: 0.6 }),
    go: (): SoundCue[] => [
      { preset: "kick", gain: 0.8 },
      { preset: "chime", note: 84, gain: 0.45 },
    ],
    beat: (ev): SoundCue => {
      const close = Math.max(0, Math.min(1, Number(ev.data?.closeness ?? 0)));
      const note = 57 + PENTA[Math.round(close * (PENTA.length - 1))];
      return { preset: "marimba", note, gain: 0.32 };
    },
    lead: (ev): SoundCue => {
      const racer = Number(ev.data?.racer ?? 0);
      return { preset: "pluck", note: LEAD_NOTES[racer], gain: 0.3, pan: PAN[racer] };
    },
    found: (ev): SoundCue[] => {
      const place = Number(ev.data?.place ?? 1);
      const racer = Number(ev.data?.racer ?? 0);
      const root = [84, 79, 76, 72][place - 1] ?? 72;
      return [
        { preset: "shatter", gain: place === 1 ? 0.5 : 0.25, pan: PAN[racer] },
        { preset: "chime", note: root, gain: 0.5, pan: PAN[racer] * 0.5 },
        { preset: "chime", note: root + 7, gain: 0.3, pan: PAN[racer] * 0.5 },
      ];
    },
    finish: (): SoundCue[] => [72, 76, 79, 84].map((note) => ({ preset: "chime", note, gain: 0.45 })),
  },
});

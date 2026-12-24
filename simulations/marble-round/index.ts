import { defineSimulation } from "@reels/core";
import { chord, run } from "@reels/tunes";
import { init, isFinished, params, step, vary } from "./logic";
import * as sounds from "./sounds";
import { view } from "./view";

export default defineSimulation({
  id: "marble-round",
  name: "Marble round",
  description: "Marbles bounce down a field of posts, and every bounce plays the next note of a tune.",
  params,
  vary,
  video: { maxSeconds: 59, tailSeconds: 2.5 },
  finishWindow: [15, 45],
  init,
  step,
  isFinished,
  view,
  ownsHook: true,
  hooks: ({ tune, marbles }) =>
    tune === "original"
      ? ["Every bounce is a note", `Wait for marble number ${marbles}`, "One tune, played by marbles"]
      : ["Can you name this tune?", `Name it before marble ${marbles}`, "Every bounce is a note"],
  sounds: { note: sounds.note, chord, run },
});

import type { Fighter } from "./fighter";
import { walk } from "./walk";

/** Goes on from any of its tiles. */
export const random: Fighter = {
  name: "Random",
  style: "Just guesses",
  colors: { embers: 0x9672f5, graphite: 0x9680e2, bright: 0x7a4e9f, dark: 0x9a6fc6 },
  automatic: true,
  enter: (field) => walk(field, "any"),
};

import type { Fighter } from "./fighter";
import { walk } from "./walk";

/** Depth-first search: goes on from its newest tile, and back only when it is stuck. */
export const dfs: Fighter = {
  name: "DFS",
  style: "Snakes around",
  colors: { embers: 0xff7a55, graphite: 0xee7a5f, bright: 0xe4572e, dark: 0xe4572e },
  twin: "rocket",
  automatic: false,
  enter: (field) => walk(field, "newest"),
};

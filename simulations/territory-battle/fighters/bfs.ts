import type { Fighter } from "./fighter";
import { oldest } from "./nearest";

/** Breadth-first search: goes on from its oldest tile, so its land grows evenly on all sides. */
export const bfs: Fighter = {
  name: "BFS",
  style: "Spreads evenly",
  colors: { embers: 0x3fcfa4, graphite: 0x5fc4a3, bright: 0x1f9e8f, dark: 0x1f9e8f },
  automatic: true,
  enter: oldest,
};

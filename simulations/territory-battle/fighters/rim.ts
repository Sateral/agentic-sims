import type { Fighter } from "./fighter";
import { nearest } from "./nearest";

/** Takes the edge of the circle first, and works its way in from there. */
export const rim: Fighter = {
  name: "Rim",
  style: "Loves the edge",
  colors: { embers: 0x62b6fa, graphite: 0x6cb2f2, bright: 0x36495a, dark: 0xb5cbe0 },
  twin: "bubbles",
  automatic: false,
  enter(field) {
    const middle = (field.board.next.length - 1) / 2;
    const fromEdge = field.distancesTo(middle).map((d) => -d);
    return nearest(field, () => fromEdge);
  },
};

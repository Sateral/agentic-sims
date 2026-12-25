import type { Fighter } from "./fighter";
import { openTiles } from "./walk";

/** Goes on from its newest tile and turns right whenever it can. */
export const spiral: Fighter = {
  name: "Spiral",
  style: "Keeps turning",
  colors: { embers: 0xffb4da, graphite: 0xf9c3da, bright: 0xe58fb0, dark: 0xe58fb0 },
  twin: "swirl",
  automatic: false,
  enter(field) {
    const open = openTiles(field);
    let { facing } = field;
    return {
      add: open.add,
      choose() {
        const from = open.find("newest");
        if (from < 0) return -1;
        const around = field.board.next[from];
        const options = field.targets(from);
        // Right if it can, else straight on, left, or back.
        const by = [1, 0, 3, 2].find((d) => options.includes(around[(facing + d) % 4]))!;
        facing = (facing + by) % 4;
        return around[facing];
      },
    };
  },
};

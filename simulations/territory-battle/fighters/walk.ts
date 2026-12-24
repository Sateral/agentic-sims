import type { Field, Mind } from "./fighter";

/** The tiles of its own that a fighter can go on from, in the order they came. */
export function openTiles({ board, rng, isDone, hasTarget, targets }: Field) {
  const open: number[] = [];
  const listed = new Uint8Array(board.next.length);
  return {
    add(tile: number): void {
      if (listed[tile]) return;
      listed[tile] = 1;
      open.push(tile);
    },
    /** A random target, or -1 if it finds none quickly. */
    anyTarget(): number {
      for (let tries = 0; tries < 30 && open.length; tries++) {
        const k = rng.int(0, open.length - 1);
        const from = open[k];
        if (isDone(from)) {
          listed[from] = 0;
          open[k] = open[open.length - 1];
          open.pop();
        } else if (hasTarget(from)) return rng.pick(targets(from));
      }
      return -1;
    },
    /** The newest tile that has a target next to it, or a random one, or -1. */
    find(which: "newest" | "any"): number {
      // Tiles with only safe neighbours are passed over, and kept for later.
      let passed = 0;
      while (passed < open.length) {
        const k = which === "any" ? rng.int(0, open.length - 1) : open.length - 1 - passed;
        const from = open[k];
        if (isDone(from)) {
          listed[from] = 0;
          open.splice(k, 1);
        } else if (hasTarget(from)) return from;
        else passed++;
      }
      return -1;
    },
  };
}

/** For fighters that go on from their newest tile, or from any of them, to a random target next to it. */
export function walk(field: Field, which: "newest" | "any"): Mind {
  const open = openTiles(field);
  return {
    add: open.add,
    choose() {
      const from = open.find(which);
      return from < 0 ? -1 : field.rng.pick(field.targets(from));
    },
  };
}

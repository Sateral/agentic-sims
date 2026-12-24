import { Border } from "./border";
import type { Field, Mind } from "./fighter";

/** For fighters that always paint the target nearest to some place. `distances` says how far each tile is from it now. */
export function nearest(field: Field, distances: () => Float64Array): Mind {
  const border = new Border(field.board.next.length, true, field.isDone, field.readyAt);
  return {
    ...listening(border),
    choose() {
      const far = distances();
      const from = border.nearest(far, field.turn());
      return from < 0 ? -1 : field.targets(from).reduce((a, b) => (far[b] < far[a] ? b : a));
    },
  };
}

/** For fighters that go on from their oldest tile. */
export function oldest(field: Field): Mind {
  const border = new Border(field.board.next.length, false, field.isDone, field.readyAt);
  // All tiles are equally far, and then the oldest comes first.
  const anywhere = new Float64Array(field.board.next.length);
  return {
    ...listening(border),
    choose() {
      const from = border.nearest(anywhere, field.turn());
      return from < 0 ? -1 : field.rng.pick(field.targets(from));
    },
  };
}

const listening = (border: Border) => ({
  add: (tile: number) => border.add(tile),
  doubt: (tile: number) => border.doubt(tile),
  wake: (tile: number) => border.wake(tile),
});

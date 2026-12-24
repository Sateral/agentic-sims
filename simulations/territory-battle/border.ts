interface Entry {
  key: number;
  /** Breaks ties. */
  order: number;
  tile: number;
  /** The entry is out of date once its tile has a newer version. */
  version: number;
}

const before = (a: Entry, b: Entry) => a.key < b.key || (a.key === b.key && a.order < b.order);

/** A binary heap: the lowest entry is always first. */
class Heap {
  private readonly items: Entry[] = [];

  get first(): Entry | undefined {
    return this.items[0];
  }

  push(entry: Entry): void {
    const { items } = this;
    let at = items.length;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (!before(entry, items[up])) break;
      items[at] = items[up];
      at = up;
    }
    items[at] = entry;
  }

  pop(): void {
    const { items } = this;
    const entry = items.pop()!;
    if (!items.length) return;
    let at = 0;
    for (;;) {
      let down = 2 * at + 1;
      if (down >= items.length) break;
      if (down + 1 < items.length && before(items[down + 1], items[down])) down++;
      if (!before(items[down], entry)) break;
      items[at] = items[down];
      at = down;
    }
    items[at] = entry;
  }
}

/**
 * The tiles a fighter can go on from, for one that always takes the nearest to some place. Looking through all of
 * them on every turn takes far too long on a fine board, so they are kept in order. Between equally near tiles the
 * one listed first wins.
 *
 * Tiles that are done, with nothing left to paint next to them, are taken off. A tile that is listed again later
 * goes to the back, so when that happens decides who wins a battle: `thorough` takes all of them off on every
 * turn, otherwise only those listed before the tile that is found.
 */
export class Border {
  private readonly order: Float64Array;
  private readonly version: Int32Array;
  private readonly asleep: Uint8Array;
  /** Tiles in order of distance, for each place that was asked about. */
  private readonly heaps = new Map<Float64Array, Heap>();
  /** Tiles that have nothing to paint next to them for now, by the turn on which that changes. */
  private readonly sleeping = new Heap();
  /** Tiles that may be done, and would not be noticed on the way. */
  private doubtful: number[] = [];
  private added = 0;

  /** `readyAt` gives the turn from which something next to a tile can be painted. */
  constructor(
    size: number,
    private readonly thorough: boolean,
    private readonly isDone: (tile: number) => boolean,
    private readonly readyAt: (tile: number) => number,
  ) {
    this.order = new Float64Array(size);
    this.version = new Int32Array(size);
    this.asleep = new Uint8Array(size);
  }

  add(tile: number): void {
    if (this.order[tile]) return;
    this.order[tile] = ++this.added;
    this.enter(tile);
  }

  private remove(tile: number): void {
    this.order[tile] = this.asleep[tile] = 0;
    this.version[tile]++;
  }

  /** Call when a tile may have become done. */
  doubt(tile: number): void {
    if (this.thorough || this.asleep[tile]) this.doubtful.push(tile);
  }

  /** Call when something next to a tile changed. */
  wake(tile: number): void {
    if (!this.asleep[tile]) return;
    this.asleep[tile] = 0;
    this.version[tile]++;
    this.enter(tile);
  }

  /** The tile with the lowest distance that has something to paint next to it, or -1. */
  nearest(distances: Float64Array, turn: number): number {
    if (this.thorough) this.clear(-1);
    const found = this.find(distances, turn);
    if (!this.thorough) this.clear(found);
    return found;
  }

  /** Takes doubtful tiles off that are done, if they were listed before `found`. */
  private clear(found: number): void {
    this.doubtful = this.doubtful.filter((tile) => {
      if (!this.isDone(tile)) return false;
      if (found >= 0 && this.order[tile] > this.order[found]) return true;
      this.remove(tile);
      return false;
    });
  }

  private find(distances: Float64Array, turn: number): number {
    for (let e = this.sleeping.first; e && e.key <= turn; e = this.sleeping.first) {
      this.sleeping.pop();
      if (e.version === this.version[e.tile]) this.wake(e.tile);
    }
    let heap = this.heaps.get(distances);
    if (!heap) {
      this.heaps.set(distances, (heap = new Heap()));
      this.order.forEach((order, tile) => {
        if (order && !this.asleep[tile]) heap!.push(this.entry(tile, distances[tile]));
      });
    }
    for (let e = heap.first; e; e = heap.first) {
      if (e.version === this.version[e.tile]) {
        if (this.isDone(e.tile)) {
          this.remove(e.tile);
          continue;
        }
        const ready = this.readyAt(e.tile);
        if (ready <= turn) return e.tile;
        this.asleep[e.tile] = 1;
        this.version[e.tile]++;
        this.sleeping.push(this.entry(e.tile, ready));
      }
      heap.pop();
    }
    return -1;
  }

  private enter(tile: number): void {
    for (const [distances, heap] of this.heaps) heap.push(this.entry(tile, distances[tile]));
  }

  private entry(tile: number, key: number): Entry {
    return { key, order: this.order[tile], tile, version: this.version[tile] };
  }
}

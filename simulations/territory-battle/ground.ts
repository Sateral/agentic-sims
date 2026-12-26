import type { Rng } from "@reels/core";
import { FREE, type Board } from "./board";

/** How long a taken square is safe, in turns per tile. */
const SAFE = 0.06;
/** How long a tile holds out with one rival on three sides, in turns per tile. Ten times as long in the beginning. */
const HOLDS_OUT = { thin: 0.025, thick: 0.01 };

export interface GroundRules {
  /** A square that was taken from a rival is safe for a while, so two fighters cannot swap one forever. */
  safe: boolean;
  /** Scraps between thick lines fall sooner. */
  thick: boolean;
  /** Whether tiles that a rival closes in on fall at all. Only needed with fighters that leave them all over the place. */
  falls: boolean;
}

/**
 * The ground of a battle: who holds which tile, what can be painted now and what is about to fall. It knows nothing of
 * fighters, turns or weapons; `battle.ts` says what happens to it.
 */
export class Ground {
  /** Who holds each tile, FREE if nobody does. Change it with `give` and `clear` only. */
  readonly owner: Int8Array;
  turn = 0;
  /** For each held tile, how many tiles next to it its owner could still paint, now or later. */
  private readonly edges: Int8Array;
  /** Until which turn each taken tile is safe, and each cleared one burns. */
  private readonly safeUntil: Int32Array;
  private readonly burnsUntil: Int32Array;
  /** Tiles that may fall to a rival around them, by the turn on which that happens. */
  private readonly falling = new Map<number, number[]>();
  private readonly besieged: Uint8Array;

  /** `changed` hears of every held tile around which something changed, and whether its owner has nothing left to do there. */
  constructor(
    private board: Board,
    private readonly rng: Rng,
    private readonly rules: GroundRules,
    private readonly changed: (owner: number, tile: number, done: boolean) => void,
  ) {
    const size = board.next.length;
    this.owner = new Int8Array(size).fill(FREE);
    this.edges = new Int8Array(size);
    this.safeUntil = new Int32Array(size);
    this.burnsUntil = new Int32Array(size);
    this.besieged = new Uint8Array(size);
  }

  /** Gives a tile to a fighter, and returns who had it before. */
  give(tile: number, to: number): number {
    const before = this.owner[tile];
    this.owner[tile] = to;
    this.recount(tile);
    if (before !== FREE && this.rules.safe) this.safeUntil[tile] = this.turn + SAFE * this.board.area;
    return before;
  }

  /** Takes tiles from whoever has them. */
  clear(tiles: number[]): void {
    for (const tile of tiles) this.owner[tile] = FREE;
    for (const tile of tiles) this.recount(tile);
  }

  /** The circle breaks open: there is more to paint next to its edge. */
  open(board: Board): void {
    this.board = board;
    for (const tile of board.tiles) this.edges[tile] = this.count(tile);
  }

  /** Nobody can paint this tile for so many turns, unless someone still holds it. */
  burn(tile: number, turns: number): void {
    this.burnsUntil[tile] = this.turn + turns;
  }

  /** Whether a fighter can paint a tile now. -1, which lies outside the board, is nobody's target. */
  isTarget(fighter: number, tile: number): boolean {
    return tile >= 0 && this.owner[tile] !== fighter && this.heldUntil(tile) <= this.turn;
  }

  hasTarget(fighter: number, [a, b, c, d]: number[]): boolean {
    return this.isTarget(fighter, a) || this.isTarget(fighter, b) || this.isTarget(fighter, c) || this.isTarget(fighter, d);
  }

  /** The first turn on which a fighter can paint one of the tiles next to this one. */
  readyAt(fighter: number, tile: number): number {
    let first = Infinity;
    for (const n of this.board.next[tile]) if (n >= 0 && this.owner[n] !== fighter) first = Math.min(first, this.heldUntil(n));
    return first;
  }

  /** Whether a fighter has nothing left to paint next to a tile, now or later, or the tile is no longer its own. */
  isDone(fighter: number, tile: number): boolean {
    return this.owner[tile] !== fighter || this.edges[tile] === 0;
  }

  /**
   * The tiles that fall this turn, each with the rival it falls to. A tile with one rival on three sides falls to that rival
   * before long. So thin strokes through someone's land wither, and what looks like noise turns back into land that anyone can
   * follow. Each is looked at when its turn comes, as the ones before it may have saved it.
   */
  *fallen(): Generator<{ tile: number; to: number }> {
    const due = this.falling.get(this.turn);
    if (!due) return;
    this.falling.delete(this.turn);
    for (const tile of due) {
      this.besieged[tile] = 0;
      const to = this.besieger(tile);
      if (to === FREE) continue;
      const until = Math.max(this.safeUntil[tile], this.burnsUntil[tile]);
      if (until > this.turn) this.besiege(tile, until);
      else yield { tile, to };
    }
  }

  private heldUntil(tile: number): number {
    return (this.owner[tile] === FREE ? this.burnsUntil : this.safeUntil)[tile];
  }

  /** Who has at least three sides of a tile that is not theirs, or FREE. */
  private besieger(tile: number): number {
    const { owner } = this;
    const sides = this.board.next[tile];
    // Of three sides alike, one is among the first two.
    for (let k = 0; k < 2; k++) {
      const by = sides[k] < 0 ? FREE : owner[sides[k]];
      if (by === FREE || by === owner[tile]) continue;
      let count = 0;
      for (const n of sides) if (n >= 0 && owner[n] === by) count++;
      if (count > 2) return by;
    }
    return FREE;
  }

  private besiege(tile: number, until: number): void {
    this.besieged[tile] = 1;
    const then = this.falling.get(until);
    if (then) then.push(tile);
    else this.falling.set(until, [tile]);
  }

  /** Works out everything that follows from a tile changing hands, for it and the tiles next to it. */
  private recount(tile: number): void {
    const { owner, edges, turn } = this;
    const { next, area } = this.board;
    for (let k = -1; k < 4; k++) {
      const t = k < 0 ? tile : next[tile][k];
      if (t < 0) continue;
      if (this.rules.falls && !this.besieged[t] && this.besieger(t) !== FREE) {
        const holds = ((this.rules.thick ? HOLDS_OUT.thick : HOLDS_OUT.thin) * area) / Math.min(1, Math.max(0.1, turn / area));
        this.besiege(t, turn + Math.ceil(holds * this.rng.range(0.5, 1.5)));
      }
      if (owner[t] === FREE) continue;
      edges[t] = this.count(t);
      this.changed(owner[t], t, edges[t] === 0);
    }
  }

  /** How many tiles next to a tile its owner could still paint, now or later. */
  private count(tile: number): number {
    let count = 0;
    for (const n of this.board.next[tile]) if (n >= 0 && this.owner[n] !== this.owner[tile]) count++;
    return count;
  }
}

import type { Layer, Lights, Pixi, Shape } from "@reels/drawing";

/** What a bot or a surprise may draw with. Everything is in pixels of the video, not relative to whoever draws. */
export interface Scene {
  pixi: Pixi;
  /** For a bot: behind its body. For a surprise: above all bots. */
  layer: Layer;
  /** Lines and shapes that shine. Empty at the start of every picture. */
  shine: Shape;
  lights: Lights;
  /** A picture painted once, that can then be moved and turned. Its middle is at `[0, 0]` for the painter. */
  picture(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void): InstanceType<Pixi["Sprite"]>;
}

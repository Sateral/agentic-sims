import type { Label, Pixi } from "./pixi";

/** Bundled with the player, in the weights 600 and 800. */
export const FONT = "Bricolage Grotesque, Arial, sans-serif";

export function label(pixi: Pixi, text: string, fontSize: number, fill: number, fontWeight: "600" | "800" = "800"): Label {
  return new pixi.Text({ text, style: { fontFamily: FONT, fontWeight, fontSize, fill } });
}

/** The scale at which a text is at most this wide, and never larger than it was made. */
export const fitted = (text: Label, width: number) => Math.min(1, width / (text.width / text.scale.x));

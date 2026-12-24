import { z } from "zod";

/**
 * The "Look" setting of simulations that can be drawn dark or bright. Only a view may read it, so the same
 * seed gives the same video in both. Automatic videos are dark: most people scroll at night, in the dark.
 */
export const look = z.enum(["dark", "bright"]).default("dark").meta({
  title: "Look",
  description: "Dark is easier on the eyes at night. It changes the colours only, not what happens.",
  labels: { dark: "Dark", bright: "Bright" },
});
export type Look = z.infer<typeof look>;

/** Text and highlights on a dark background. Pure white glares there. */
export const CHALK = 0xf2f1ee;
/** How much of its colour something keeps on a dark background once nothing happens to it any more. */
export const DIM = 0.42;

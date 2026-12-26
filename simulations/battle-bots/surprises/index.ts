import { cursor } from "./cursor";
import { disco } from "./disco";
import { magnet } from "./magnet";
import type { Surprise } from "./surprise";
import { train } from "./train";

/**
 * Every surprise there is. The settings, automatic videos, sounds and pictures all follow from this list. Seeds pick
 * from it by position, so new ones go at the end.
 */
export const SURPRISES = { train, cursor, magnet, disco } satisfies Record<string, Surprise>;

export type SurpriseId = keyof typeof SURPRISES;
export const SURPRISE_IDS = Object.keys(SURPRISES) as [SurpriseId, ...SurpriseId[]];

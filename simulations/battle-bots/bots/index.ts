import { axe } from "./axe";
import type { BotKind } from "./bot";
import { gun } from "./gun";
import { laser } from "./laser";
import { sword } from "./sword";

/**
 * Every kind of bot there is. The settings, automatic videos, sounds and pictures all follow from this list. Seeds pick
 * from it by position, so new ones go at the end.
 */
export const BOTS = { axe, sword, gun, laser } satisfies Record<string, BotKind>;

export type BotId = keyof typeof BOTS;
export const BOT_IDS = Object.keys(BOTS) as [BotId, ...BotId[]];

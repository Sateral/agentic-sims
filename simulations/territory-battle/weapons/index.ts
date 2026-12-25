import type { SoundRule } from "@reels/core";
import { cat } from "./cat";
import { nuke } from "./nuke";
import { orbital } from "./orbital";
import { shotgun } from "./shotgun";
import type { Weapon } from "./weapon";

/** Every weapon there is. The settings, automatic videos, sounds and pictures all follow from this list. */
export const WEAPONS = { cat, nuke, orbital, shotgun } satisfies Record<string, Weapon>;

export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_IDS = Object.keys(WEAPONS) as [WeaponId, ...WeaponId[]];

export const weaponOf = (id: WeaponId): Weapon => WEAPONS[id];

/** The sounds of all weapons together. */
export const weaponSounds: Record<string, SoundRule> = Object.assign({}, ...Object.values(WEAPONS).map((weapon) => weapon.sounds));

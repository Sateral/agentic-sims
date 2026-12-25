/** Curves for anything that moves, fades or grows. All of them stay between 0 and 1. */

export const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** 0 before `from`, 1 after `to`, straight in between. */
export const ramp = (t: number, from: number, to: number) => clamp((t - from) / (to - from));

/** Fast at first, then settles. */
export const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

/** Slow at both ends. */
export const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

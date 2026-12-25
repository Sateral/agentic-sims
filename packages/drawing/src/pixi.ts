import type { ViewContext } from "@reels/core";

/** The PixiJS module a view is given. Nothing here imports it, so that simulations also load without a browser. */
export type Pixi = ViewContext<unknown>["pixi"];
export type Layer = InstanceType<Pixi["Container"]>;
export type Shape = InstanceType<Pixi["Graphics"]>;
export type Label = InstanceType<Pixi["Text"]>;

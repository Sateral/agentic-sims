import * as PIXI from "pixi.js";
import { createRng, SimRun, type FrameInfo, type RunOptions, type SimulationDefinition, type SimView } from "@reels/core";
import { loadFonts } from "./fonts";

/** Shared overlay drawn above every simulation: the hook caption. */
function hookOverlay(text: string, width: number, height: number): PIXI.Container {
  const layer = new PIXI.Container();
  if (!text) return layer;
  const caption = new PIXI.Text({
    text,
    style: {
      fontFamily: "Arial Black, Arial, sans-serif",
      fontWeight: "900",
      fontSize: 76,
      fill: 0xffffff,
      align: "center",
      wordWrap: true,
      wordWrapWidth: width * 0.84,
      stroke: { color: 0x000000, width: 12, join: "round" },
      dropShadow: { color: 0x000000, blur: 10, distance: 0, alpha: 0.7 },
      lineHeight: 88,
    },
  });
  caption.anchor.set(0.5);
  caption.position.set(width / 2, height * 0.12);
  layer.addChild(caption);
  return layer;
}

export interface Player {
  app: PIXI.Application;
  run: SimRun;
  /** Advance one video frame and draw it. */
  renderNext(): FrameInfo;
  destroy(): void;
}

/** `scale` shrinks the drawn picture without changing the simulation; drafts use it to render faster. */
export async function createPlayer(def: SimulationDefinition, options: RunOptions, scale = 1): Promise<Player> {
  const run = new SimRun(def, options);
  const { width, height } = run.video;
  await loadFonts();
  const app = new PIXI.Application();
  await app.init({
    width,
    height,
    resolution: scale,
    autoDensity: false,
    antialias: true,
    preference: "webgl",
    preserveDrawingBuffer: true,
    autoStart: false,
    background: 0x000000,
  });

  const simLayer = new PIXI.Container();
  app.stage.addChild(simLayer);
  const view: SimView<unknown> = def.view({
    pixi: PIXI,
    app,
    stage: simLayer,
    width,
    height,
    params: run.params,
    seed: options.seed,
    rng: createRng(options.seed, "view"),
    hook: run.hook,
  });
  if (!def.ownsHook) app.stage.addChild(hookOverlay(run.hook, width, height));

  // Draw frame 0 so the first image is the starting state.
  view.update(run.state, { frame: 0, time: 0, events: [], finished: false, finishTime: null });
  app.render();

  return {
    app,
    run,
    renderNext() {
      const info = run.advanceFrame();
      view.update(run.state, info);
      app.render();
      return info;
    },
    destroy() {
      view.destroy?.();
      app.destroy(true, { children: true });
    },
  };
}

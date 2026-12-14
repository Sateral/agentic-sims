import { createPlayer, type Player } from "./player";
import { simulations } from "./registry";
import { renderToSocket } from "./render-mode";

declare global {
  interface Window {
    __reels: { ready: true; simulations: string[]; render: typeof renderToSocket };
  }
}

const url = new URL(location.href);

if (url.searchParams.get("mode") === "render") {
  document.body.classList.add("render");
  window.__reels = { ready: true, simulations: Object.keys(simulations), render: renderToSocket };
} else {
  startPreview();
}

/** Live preview: plays the simulation in real time with the exact same code the renderer uses. */
function startPreview() {
  const simSelect = document.getElementById("sim") as HTMLSelectElement;
  const seedInput = document.getElementById("seed") as HTMLInputElement;
  const info = document.getElementById("info")!;
  const stage = document.getElementById("stage")!;

  for (const def of Object.values(simulations)) {
    simSelect.add(new Option(def.name, def.id));
  }
  simSelect.value = url.searchParams.get("sim") ?? simSelect.options[0]?.value ?? "";
  seedInput.value = url.searchParams.get("seed") ?? String(Math.floor(Math.random() * 1e6));

  let player: Player | null = null;
  let raf = 0;
  let generation = 0;

  async function start() {
    const gen = ++generation;
    cancelAnimationFrame(raf);
    player?.destroy();
    player = null;
    stage.replaceChildren();
    const def = simulations[simSelect.value];
    if (!def) {
      info.textContent = "No simulations found in /simulations.";
      return;
    }
    const seed = Number(seedInput.value) || 0;
    history.replaceState(null, "", `?sim=${def.id}&seed=${seed}`);
    const p = await createPlayer(def, { seed });
    if (gen !== generation) return p.destroy();
    player = p;
    stage.appendChild(p.app.canvas);

    const fps = p.run.video.fps;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      acc += Math.min(0.25, (now - last) / 1000);
      last = now;
      while (acc >= 1 / fps && !p.run.done) {
        acc -= 1 / fps;
        p.renderNext();
      }
      const finish = p.run.finishTime === null ? "not yet" : `${p.run.finishTime.toFixed(2)} s`;
      info.textContent =
        `time    ${p.run.time.toFixed(2)} s\nfinish  ${finish}\nevents  ${p.run.events.length}\n` +
        `hook    ${p.run.hook}\n\nparams\n${JSON.stringify(p.run.params, null, 2)}`;
      if (!p.run.done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  simSelect.onchange = start;
  seedInput.onchange = start;
  document.getElementById("restart")!.onclick = start;
  document.getElementById("random")!.onclick = () => {
    seedInput.value = String(Math.floor(Math.random() * 1e6));
    start();
  };
  start();
}

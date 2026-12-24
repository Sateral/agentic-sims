import { createPlayback, type Playback } from "./playback";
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

/** Live preview, for writing simulations. */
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

  // Browsers only allow sound after a click, and the picture follows the sound.
  const audio = new AudioContext();
  document.addEventListener("click", () => audio.resume());

  let playback: Playback | undefined;
  /** Runs one start after the other, as only one playback can exist. */
  let queue = Promise.resolve();

  function start() {
    const def = simulations[simSelect.value];
    const seed = Number(seedInput.value) || 0;
    if (!def) {
      info.textContent = "No simulations found in /simulations.";
      return;
    }
    history.replaceState(null, "", `?sim=${def.id}&seed=${seed}`);
    queue = queue.then(async () => {
      playback?.destroy();
      const p = (playback = await createPlayback(def, { seed }, { audio, onTime: () => show(p) }));
      stage.replaceChildren(p.canvas);
      show(p);
    });
  }

  function show({ run, seconds, finishTime }: Playback) {
    info.textContent =
      `${audio.state === "running" ? "" : "Click anywhere to play.\n\n"}time    ${run.time.toFixed(2)} of ${seconds.toFixed(2)} s\n` +
      `finish  ${finishTime?.toFixed(2) ?? "never"} s\nevents  ${run.events.length}\nhook    ${run.hook}\n\nparams\n${JSON.stringify(run.params, null, 2)}`;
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

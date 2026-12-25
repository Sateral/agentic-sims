import { mixEvents, SAMPLE_RATE } from "@reels/audio";
import { SimRun, type RunOptions, type SimulationDefinition } from "@reels/core";
import { fetchInstruments } from "./instruments";
import { createPlayer } from "./player";

export interface PlaybackOptions {
  /** Also the clock: suspend it to pause the picture and the sound, resume it to go on. */
  audio: AudioContext;
  /** Where the sound goes, default the speakers. */
  output?: AudioNode;
  /** Size of the picture relative to the video's. */
  scale?: number;
  onTime?: (seconds: number) => void;
  onEnd?: () => void;
}

export interface Playback {
  canvas: HTMLCanvasElement;
  run: SimRun;
  /** Length of the whole video, in seconds. */
  seconds: number;
  /** When the simulation ends in it, before the outro. Null when it never does. */
  finishTime: number | null;
  destroy(): void;
}

/** How long one screen refresh may spend on catching up, so that a slow machine stays usable. */
const CATCH_UP_MS = 40;

/**
 * Plays a simulation in real time, with the picture and the sound its rendered video has. The sound of the whole run is
 * made first and the picture follows it, so the two cannot drift apart. Only one can exist at a time: `destroy` clears
 * what PixiJS shares between canvases.
 */
export async function createPlayback(def: SimulationDefinition, options: RunOptions, playback: PlaybackOptions): Promise<Playback> {
  const { audio, output = audio.destination, scale, onTime, onEnd } = playback;
  await fetchInstruments();
  const whole = new SimRun(def, options).runToEnd();
  const { fps } = whole.video;
  const seconds = (whole.frame + 1) / fps;
  const mix = mixEvents({ events: whole.events, sounds: def.sounds ?? {}, params: whole.params, durationSeconds: seconds });
  const sound = audio.createBuffer(2, mix.length / 2, SAMPLE_RATE);
  for (const side of [0, 1]) {
    const samples = sound.getChannelData(side);
    for (let i = 0; i < samples.length; i++) samples[i] = mix[i * 2 + side];
  }
  const player = await createPlayer(def, options, scale);

  const source = audio.createBufferSource();
  source.buffer = sound;
  source.connect(output);
  source.start();
  const startedAt = audio.currentTime;

  let refresh = requestAnimationFrame(function show() {
    // What is heard now left the clock a moment ago; with wireless headphones that is easy to notice.
    const heard = audio.currentTime - startedAt - (audio.outputLatency || 0);
    const target = Math.floor(heard * fps);
    const until = performance.now() + CATCH_UP_MS;
    const before = player.run.frame;
    while (player.run.frame < target && !player.run.done && performance.now() < until) player.step();
    if (player.run.frame !== before) {
      player.draw();
      onTime?.(player.run.time);
    }
    if (player.run.done) onEnd?.();
    else refresh = requestAnimationFrame(show);
  });

  return {
    canvas: player.app.canvas,
    run: player.run,
    seconds,
    finishTime: whole.finishTime,
    destroy() {
      cancelAnimationFrame(refresh);
      source.stop();
      source.disconnect();
      player.destroy();
    },
  };
}

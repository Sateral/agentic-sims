"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { resolveVideo } from "@reels/core";
import type { Playback } from "@reels/player";
import { Button } from "@/components/ui/button";
import { simulationDefs } from "@/lib/simulations";
import { cn } from "@/lib/utils";

export interface SimulationPlayerProps {
  sim: string;
  /** Null while there is nothing to play yet. */
  video: { seed: number; params: Record<string, unknown>; hook?: string } | null;
  /** Shown until someone presses play. */
  children?: React.ReactNode;
  onLoad?: (playback: Playback) => void;
  className?: string;
}

type State = "loading" | "playing" | "paused" | "ended";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Plays a simulation in the page, with sound and nothing rendered. Starts over by itself when its settings change. */
export function SimulationPlayer({ sim, video, children, onLoad, className }: SimulationPlayerProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [sound, setSound] = useState<{ audio: AudioContext; volume: GainNode }>();
  const [muted, setMuted] = useState(false);
  const [state, setState] = useState<State>("loading");
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [error, setError] = useState<string>();
  const [round, setRound] = useState(0);
  /** Runs loads one after the other, as only one playback can exist. */
  const queue = useRef(Promise.resolve());
  const loaded = useEffectEvent((playback: Playback) => onLoad?.(playback));
  // By value, so that a new object with the same settings does not start it over.
  const request = video && JSON.stringify(video);

  useEffect(() => {
    if (!sound || !request) return;
    const { audio, volume } = sound;
    let playback: Playback | undefined;
    let gone = false;
    setState("loading");
    setError(undefined);
    queue.current = queue.current.then(async () => {
      if (gone) return;
      try {
        const def = simulationDefs.get(sim);
        if (!def) throw new Error("This simulation no longer exists.");
        // Drawing is a large download, so it only comes when someone wants to watch.
        const { createPlayback } = await import("@reels/player");
        if (gone) return;
        const made = await createPlayback(def, JSON.parse(request), {
          audio,
          output: volume,
          scale: Math.min(1, (frame.current!.clientWidth * devicePixelRatio) / resolveVideo(def).width),
          onTime: (seconds) => setTime(Math.floor(seconds * 10) / 10), // not on every frame
          onEnd: () => setState("ended"),
        });
        if (gone) return made.destroy();
        playback = made;
        made.canvas.className = "size-full";
        frame.current!.replaceChildren(made.canvas);
        setTime(0);
        setLength(made.seconds);
        setState(audio.state === "suspended" ? "paused" : "playing");
        loaded(made);
      } catch (err) {
        if (!gone) setError(err instanceof Error ? err.message : String(err));
      }
    });
    return () => {
      gone = true;
      playback?.destroy();
    };
  }, [sound, request, sim, round]);

  // Pausing the clock pauses the picture with it.
  useEffect(() => {
    if (!sound) return;
    const { audio } = sound;
    const changed = () => setState((s) => (s !== "playing" && s !== "paused" ? s : audio.state === "running" ? "playing" : "paused"));
    const hidden = () => document.hidden && void audio.suspend();
    audio.addEventListener("statechange", changed);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      audio.removeEventListener("statechange", changed);
      document.removeEventListener("visibilitychange", hidden);
      void audio.close();
    };
  }, [sound]);

  /** Browsers only allow sound that begins with a click. */
  const start = () => {
    const audio = new AudioContext();
    const volume = audio.createGain();
    volume.connect(audio.destination);
    setSound({ audio, volume });
  };
  const again = () => {
    void sound?.audio.resume();
    setRound(round + 1);
  };
  const toggle = () => void (state === "playing" ? sound?.audio.suspend() : sound?.audio.resume());
  const mute = () => {
    sound!.volume.gain.value = muted ? 1 : 0;
    setMuted(!muted);
  };

  const loading = sound !== undefined && !error && (state === "loading" || !request);
  return (
    <div className={cn("relative aspect-[9/16] overflow-hidden rounded-xl bg-black text-white", className)}>
      <div ref={frame} className="size-full" />
      {!sound && (
        <button type="button" onClick={start} className="group absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-sm text-white/70">
          {children}
          <span className="relative flex size-14 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition-colors group-hover:bg-white/25">
            <Play className="size-6 fill-current" />
          </span>
          <span className="relative">Play it now, without rendering</span>
        </button>
      )}
      {loading && (
        <div role="status" aria-label="Loading" className="absolute inset-0 flex items-center justify-center bg-black/50">
          <Loader2 className="size-6 animate-spin" />
        </div>
      )}
      {error && <p className="absolute inset-0 flex items-center justify-center bg-black p-6 text-center text-sm text-white/70">{error}</p>}
      {sound && !loading && !error && (
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/70 to-transparent p-2 pt-8">
          <div className="mx-1 h-1 overflow-hidden rounded-full bg-white/25">
            <div className="h-full bg-white" style={{ width: `${length ? Math.min(100, (100 * time) / length) : 0}%` }} />
          </div>
          <div className="flex items-center gap-1">
            {state === "ended" ? (
              <Control label="Play again" onClick={again}><RotateCcw /></Control>
            ) : (
              <>
                <Control label={state === "playing" ? "Pause" : "Play"} onClick={toggle}>{state === "playing" ? <Pause /> : <Play />}</Control>
                <Control label="Start over" onClick={again}><RotateCcw /></Control>
              </>
            )}
            <Control label={muted ? "Unmute" : "Mute"} onClick={mute}>{muted ? <VolumeX /> : <Volume2 />}</Control>
            <span className="ml-auto pr-2 text-xs tabular-nums text-white/80">{clock(time)} / {clock(length)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Control({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={onClick} className="text-white hover:bg-white/20 hover:text-white">
      {children}
    </Button>
  );
}

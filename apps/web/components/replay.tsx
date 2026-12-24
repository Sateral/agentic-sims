"use client";

import { useState } from "react";
import { SimulationPlayer, type SimulationPlayerProps } from "@/components/simulation-player";

/** A video whose file is gone, played from its recipe. Says so when the code changed since, as it may then differ. */
export function Replay({ sim, video, finishTime, sameCode, poster, postUrl, children }: {
  sim: string;
  video: SimulationPlayerProps["video"];
  /** When the simulation ended in the video. */
  finishTime: number | null;
  /** Whether the video was made with the code of this dashboard. */
  sameCode: boolean;
  poster: string | null;
  postUrl: string | null;
  children: React.ReactNode;
}) {
  const [differs, setDiffers] = useState(false);
  return (
    <div className="space-y-4 text-sm text-muted-foreground">
      <SimulationPlayer
        sim={sim}
        video={video}
        onLoad={(playback) => setDiffers(finishTime !== null && Math.abs((playback.finishTime ?? Infinity) - finishTime) > 0.01)}
      >
        {poster && <img src={poster} alt="" className="absolute inset-0 size-full object-cover opacity-60" />}
      </SimulationPlayer>
      <p>
        The video file is no longer stored. This plays it again from its seed and settings.{" "}
        {differs ? (
          <span className="text-warning">The simulation has changed since, and now plays out differently than in the video. </span>
        ) : (
          !sameCode && <span className="text-warning">The simulation has changed since, so it may look or play out differently. </span>
        )}
        {postUrl && (
          <>
            The exact video is <a href={postUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">where it was posted</a>.
          </>
        )}
      </p>
      {children}
    </div>
  );
}

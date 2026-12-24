import { Clapperboard } from "lucide-react";
import type { RenderSummary } from "@reels/services";
import { cn } from "@/lib/utils";
import { videoOnThisMachine } from "@/lib/video";

/** A 9:16 frame from the finished video (the browser fetches just enough of the file to show it). */
export function RenderThumb({ render, className }: { render: Pick<RenderSummary, "id" | "status" | "filePath">; className?: string }) {
  return (
    <div className={cn("relative aspect-[9/16] w-9 shrink-0 overflow-hidden rounded-md border bg-muted", className)}>
      {videoOnThisMachine(render) ? (
        <video src={`/api/renders/${render.id}/video#t=2`} preload="metadata" muted playsInline className="size-full object-cover" />
      ) : (
        <Clapperboard className="absolute inset-0 m-auto size-3.5 text-muted-foreground" />
      )}
    </div>
  );
}

import { Clapperboard } from "lucide-react";
import type { RenderSummary } from "@reels/services";
import { cn } from "@/lib/utils";

/** A 9:16 frame of the finished video. */
export function RenderThumb({ render, className }: { render: Pick<RenderSummary, "id" | "hasThumbnail">; className?: string }) {
  return (
    <div className={cn("relative aspect-[9/16] w-9 shrink-0 overflow-hidden rounded-md border bg-muted", className)}>
      {render.hasThumbnail ? (
        <img src={`/api/renders/${render.id}/thumbnail`} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <Clapperboard className="absolute inset-0 m-auto size-3.5 text-muted-foreground" />
      )}
    </div>
  );
}

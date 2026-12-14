import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const tone: Record<string, string> = {
  queued: "bg-muted-foreground",
  rendering: "bg-primary animate-pulse",
  uploading: "bg-primary animate-pulse",
  done: "bg-success",
  published: "bg-success",
  failed: "bg-destructive",
};

/** Status as a dot plus its name, so color never carries the meaning alone. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className="gap-1.5 rounded-full font-normal capitalize text-foreground/90">
      <span className={cn("size-1.5 rounded-full", tone[status] ?? tone.queued)} />
      {status}
    </Badge>
  );
}

import Link from "next/link";
import type { RenderSummary } from "@reels/services";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ago, seconds } from "@/lib/format";
import { DeleteRender } from "./delete-renders";
import { ProgressBar } from "./progress-bar";
import { RenderThumb } from "./render-thumb";
import { StatusBadge } from "./status-badge";

export function RenderTable({ rows }: { rows: { render: RenderSummary; posts: number; published: boolean }[] }) {
  if (rows.length === 0) {
    return (
      <Card className="items-center border-dashed py-12 text-sm text-muted-foreground">
        No renders yet. Queue one above and the worker picks it up.
      </Card>
    );
  }
  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Video</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Seed</TableHead>
            <TableHead className="text-right">Length</TableHead>
            <TableHead>Clip</TableHead>
            <TableHead className="text-right">Posts</TableHead>
            <TableHead className="text-right">Created</TableHead>
            <TableHead className="w-12 pr-3"><span className="sr-only">Delete</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ render: r, posts, published }) => (
            <TableRow key={r.id} className="group">
              <TableCell className="pl-5">
                <Link href={`/renders/${r.id}`} className="flex items-center gap-3">
                  <RenderThumb render={r} />
                  <div className="min-w-0">
                    <div className="truncate font-medium group-hover:text-primary">{r.hook || r.sim}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.sim}</div>
                  </div>
                </Link>
              </TableCell>
              <TableCell className="w-44">
                {r.status === "rendering" ? (
                  <div className="space-y-1.5">
                    <ProgressBar value={r.progress} />
                    <div className="text-xs text-muted-foreground tabular-nums">Rendering {Math.round(r.progress * 100)}%</div>
                  </div>
                ) : (
                  <StatusBadge status={r.status} />
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{r.seed ?? "auto"}</TableCell>
              <TableCell className="text-right tabular-nums">{seconds(r.durationSeconds)}</TableCell>
              <TableCell className="text-muted-foreground">{r.clip ? "Yes" : "None"}</TableCell>
              <TableCell className="text-right tabular-nums">{posts}</TableCell>
              <TableCell className="text-right text-muted-foreground">{ago(r.createdAt)}</TableCell>
              <TableCell className="pr-3 text-right"><DeleteRender id={r.id} status={r.status} published={published} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

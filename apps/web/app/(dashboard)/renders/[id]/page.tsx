import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ExternalLink, RotateCcw } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeleteRender } from "@/components/delete-renders";
import { PageHeader } from "@/components/page-header";
import { PostForm } from "@/components/post-form";
import { ProgressBar } from "@/components/progress-bar";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getRender, workerStatus } from "@/lib/data";
import { ago, bytes, platformName, seconds } from "@/lib/format";
import { videoOnThisMachine } from "@/lib/video";
import { retry } from "../actions";

const value = (v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? v.toFixed(2) : String(v));

export default async function RenderPage(props: PageProps<"/renders/[id]">) {
  await connection();
  const { id } = await props.params;
  const [data, worker] = await Promise.all([getRender(id), workerStatus()]);
  if (!data) notFound();
  const { render: r, posts } = data;
  const active =
    r.status === "queued" || r.status === "rendering" || posts.some((p) => p.status === "queued" || p.status === "uploading");
  const youtubePost = posts.find((p) => p.platform === "youtube");
  const canPost = r.status === "done" && (!youtubePost || youtubePost.status === "failed");

  const facts: [string, React.ReactNode][] = [
    ["Seed", r.seed ?? "Picked when rendering starts"],
    ["Length", seconds(r.durationSeconds)],
    ["Finishes at", seconds(r.finishTime)],
    ["Render time", seconds(r.renderSeconds)],
    ["File size", bytes(r.fileBytes)],
    ["Clip on top", r.clip ?? "None"],
  ];
  const params = Object.entries((r.params ?? r.overrides) as Record<string, unknown>);

  return (
    <>
      <AutoRefresh active={active} intervalMs={worker.online ? 2000 : 15_000} />
      <PageHeader
        title={r.hook ?? r.sim}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge status={r.status} />
            <span>
              {r.sim} · created {ago(r.createdAt)}
            </span>
          </span>
        }
      >
        <DeleteRender id={r.id} status={r.status} published={posts.some((p) => p.status === "published")} leavePage />
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,340px)_1fr]">
        <Card className="aspect-[9/16] overflow-hidden bg-black p-0">
          {videoOnThisMachine(r) ? (
            <video src={`/api/renders/${r.id}/video`} controls playsInline className="size-full" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-4 p-8 text-center text-sm text-muted-foreground">
              {r.status === "rendering" && (
                <>
                  <ProgressBar value={r.progress} />
                  <span className="tabular-nums">
                    {r.framesDone} / {r.framesTotal ?? "?"} frames ({Math.round(r.progress * 100)}%)
                  </span>
                </>
              )}
              {r.status === "done" && (
                <>
                  <span className="font-medium text-foreground">The video is on the worker PC</span>
                  <span>Open the dashboard on that machine to play it.{posts.some((p) => p.url) ? " Or watch the published post below." : ""}</span>
                </>
              )}
              {r.status === "queued" && (worker.online ? "Waiting for the worker to pick it up." : "The worker on your PC is off. This renders once you run npm run worker.")}
              {r.status === "failed" && (
                <form action={retry.bind(null, r.id)} className="space-y-4">
                  <p className="text-destructive">{r.error}</p>
                  <Button variant="outline" size="sm">
                    <RotateCcw /> Retry render
                  </Button>
                </form>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardContent className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              {facts.map(([k, v]) => (
                <div key={k} className="space-y-1">
                  <div className="text-xs text-muted-foreground">{k}</div>
                  <div className="truncate font-medium tabular-nums">{v}</div>
                </div>
              ))}
              {r.eventCounts && (
                <div className="col-span-full flex flex-wrap gap-2 border-t pt-4">
                  {Object.entries(r.eventCounts).map(([k, n]) => (
                    <span key={k} className="rounded-md bg-muted px-2 py-1 text-xs">
                      <span className="font-medium tabular-nums">{n}</span> <span className="text-muted-foreground">{k}</span>
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Posts</CardTitle>
              <CardDescription>
                {posts.length ? "Where this video is published." : "Not posted anywhere yet."}
                {canPost && !worker.online && " The file is on your PC, so uploads wait until the worker is on."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {posts.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="w-20 font-medium">{platformName(p.platform)}</span>
                  <StatusBadge status={p.status} />
                  {p.url && (
                    <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                      {p.url.replace("https://www.", "")} <ExternalLink className="size-3.5" />
                    </a>
                  )}
                  {p.status === "failed" && <span className="text-destructive">{p.error}</span>}
                </div>
              ))}
              {canPost && (
                <>
                  {posts.length > 0 && <Separator />}
                  <PostForm renderId={r.id} defaultTitle={`${r.hook ?? r.sim} #shorts`} />
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Parameters</CardTitle>
              <CardDescription>The exact values this video was rendered with.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              {params.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 border-b border-dashed pb-2">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="font-mono text-xs tabular-nums">{value(v)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

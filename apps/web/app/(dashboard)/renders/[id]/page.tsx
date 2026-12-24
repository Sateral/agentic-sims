import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ExternalLink } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeleteRender } from "@/components/delete-renders";
import { PageHeader } from "@/components/page-header";
import { PostForm } from "@/components/post-form";
import { Replay } from "@/components/replay";
import { RetryButton } from "@/components/retry-button";
import { ProgressBar } from "@/components/progress-bar";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getRender, workerStatus } from "@reels/services";
import { engineVersion } from "@/lib/engine";
import { ago, bytes, platformName, seconds } from "@/lib/format";
import { simulationDefs } from "@/lib/simulations";
import { whyWaiting } from "@/lib/worker";
import { renderAgain, retry } from "../actions";

/** Posting goes on after the page has its answer, for as long as Vercel allows. */
export const maxDuration = 300;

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
  const canPost = r.videoKey !== null && r.status === "done" && (!youtubePost || youtubePost.status === "failed");

  // Without its file, a video can still be played from its recipe.
  const replay = r.status === "done" && !r.videoKey && r.seed !== null && simulationDefs.has(r.sim) ? { seed: r.seed, params: r.params ?? r.overrides } : null;

  const waiting = r.status === "queued" ? await whyWaiting(r, worker) : null;

  const facts: [string, React.ReactNode][] = [
    ["Seed", r.seed ?? "None"],
    ["Length", seconds(r.durationSeconds)],
    ["Finishes at", seconds(r.finishTime)],
    ["Render time", seconds(r.renderSeconds)],
    ["File size", bytes(r.fileBytes)],
    ["Clip on top", r.clip ?? "None"],
  ];
  const params = Object.entries((r.params ?? r.overrides));

  return (
    <>
      <AutoRefresh active={active} intervalMs={worker.online ? 2000 : 15_000} />
      <PageHeader
        title={r.hook || r.sim}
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
        {replay ? (
          <Replay
            sim={r.sim}
            video={replay}
            finishTime={r.finishTime}
            sameCode={r.engineVersion === engineVersion(r.sim)}
            poster={r.hasThumbnail ? `/api/renders/${r.id}/thumbnail` : null}
            postUrl={posts.find((p) => p.url)?.url ?? null}
          >
            <RetryButton action={renderAgain.bind(null, r.id)}>Render again</RetryButton>
          </Replay>
        ) : (
          <Card className="aspect-[9/16] overflow-hidden bg-black p-0">
            {r.status === "done" && r.videoKey ? (
              // Loads nothing from storage until someone presses play.
              <video
                src={`/api/renders/${r.id}/video`}
                poster={r.hasThumbnail ? `/api/renders/${r.id}/thumbnail` : undefined}
                preload="none"
                controls
                playsInline
                className="size-full"
              />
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
                    <span className="font-medium text-white">This video is no longer stored</span>
                    <span>It cannot be played or rendered again, as its simulation no longer exists.</span>
                  </>
                )}
                {waiting && (
                  <>
                    <span>{waiting.reason}</span>
                    {waiting.retry && <RetryButton action={retry.bind(null, r.id)}>Use the current version</RetryButton>}
                  </>
                )}
                {r.status === "failed" && (
                  <>
                    <p className="text-destructive">{r.error}</p>
                    <RetryButton action={retry.bind(null, r.id)}>Retry render</RetryButton>
                  </>
                )}
              </div>
            )}
          </Card>
        )}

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
                  <PostForm renderId={r.id} defaultTitle={`${r.hook || r.sim} #shorts`} />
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

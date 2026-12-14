import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getRender } from "@/lib/data";
import { bytes, seconds } from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { ProgressBar } from "@/components/progress-bar";
import { StatusBadge } from "@/components/status-badge";
import { retry } from "../actions";
import { PostForm } from "@/components/post-form";

export default async function RenderPage(props: PageProps<"/renders/[id]">) {
  await connection();
  const { id } = await props.params;
  const data = await getRender(id);
  if (!data) notFound();
  const { render: r, posts } = data;
  const active =
    r.status === "queued" || r.status === "rendering" || posts.some((p) => p.status === "queued" || p.status === "uploading");
  const youtubePost = posts.find((p) => p.platform === "youtube");
  const canPost = r.status === "done" && (!youtubePost || youtubePost.status === "failed");

  const facts: [string, React.ReactNode][] = [
    ["Simulation", r.sim],
    ["Seed", r.seed ?? "picked when rendering starts"],
    ["Length", seconds(r.durationSeconds)],
    ["Finishes at", seconds(r.finishTime)],
    ["Render time", seconds(r.renderSeconds)],
    ["File size", bytes(r.fileBytes)],
    ["Clip on top", r.clip ?? "none"],
    ["Events", r.eventCounts ? Object.entries(r.eventCounts).map(([k, v]) => `${v} ${k}`).join(", ") : "-"],
  ];

  return (
    <div className="space-y-6">
      <AutoRefresh active={active} />
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">{r.hook ?? r.sim}</h1>
        <StatusBadge status={r.status} />
      </div>

      <div className="grid grid-cols-[minmax(0,360px)_1fr] gap-8">
        <div className="aspect-[9/16] overflow-hidden rounded-xl border border-line bg-black">
          {r.status === "done" ? (
            <video src={`/api/renders/${r.id}/video`} controls playsInline className="h-full w-full" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted">
              {r.status === "rendering" && (
                <>
                  <ProgressBar value={r.progress} />
                  <span className="tabular-nums">
                    {r.framesDone} / {r.framesTotal ?? "?"} frames ({Math.round(r.progress * 100)}%)
                  </span>
                </>
              )}
              {r.status === "queued" && "Waiting for the worker. Is npm run worker running?"}
              {r.status === "failed" && (
                <form action={retry.bind(null, r.id)} className="space-y-3">
                  <p className="text-rose-300">{r.error}</p>
                  <button className="rounded-md border border-line px-3 py-1.5 text-zinc-100 hover:bg-line/60">Retry render</button>
                </form>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>

          <section className="space-y-2">
            <h2 className="font-medium">Posts</h2>
            {posts.length === 0 ? (
              <p className="text-sm text-muted">Not posted anywhere yet.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {posts.map((p) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <span className="w-20 capitalize">{p.platform}</span>
                    <StatusBadge status={p.status} />
                    {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="truncate text-accent hover:underline">{p.url}</a>}
                    {p.status === "failed" && <span className="truncate text-rose-300">{p.error}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canPost && <PostForm renderId={r.id} defaultTitle={`${r.hook ?? r.sim} #shorts`} />}

          <section className="space-y-2">
            <h2 className="font-medium">Parameters</h2>
            <pre className="overflow-auto rounded-lg border border-line bg-panel p-3 text-xs text-muted">
              {JSON.stringify(r.params ?? r.overrides, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}

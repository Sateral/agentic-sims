import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, CircleCheck, Clapperboard, Eye, Loader, Upload } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { RenderTable } from "@/components/render-table";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { getAnalytics } from "@/lib/analytics";
import { listRenders, publishedCount, renderCounts } from "@/lib/data";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default async function Overview() {
  await connection();
  const [counts, recent, published, week] = await Promise.all([
    renderCounts(),
    listRenders(6),
    publishedCount(),
    getAnalytics({ range: "7", group: "sim" }),
  ]);
  const active = (counts.queued ?? 0) + (counts.rendering ?? 0);
  const today = new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });
  const summary = [
    active ? `${plural(active, "render")} in progress` : "No renders running",
    `${plural(week.totals.posts, "video")} posted this week`,
    counts.failed ? `${plural(counts.failed, "render")} failed` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <AutoRefresh active={active > 0} />
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-muted-foreground">{today}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{summary}.</h1>
        </div>
        <Button asChild>
          <Link href="/renders#new">
            <Clapperboard /> New render
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Videos rendered" value={counts.done ?? 0} icon={CircleCheck} hint="All time" />
        <StatCard label="In progress" value={active} icon={Loader} hint={`${counts.queued ?? 0} waiting in the queue`} />
        <StatCard label="Published" value={published} icon={Upload} hint="Across connected platforms" />
        <StatCard label="Views" value={compact.format(week.totals.views)} icon={Eye} hint="Posts from the last 7 days" />
      </div>

      <section className="mt-10 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent renders</h2>
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
            <Link href="/renders">
              All renders <ArrowRight />
            </Link>
          </Button>
        </div>
        <RenderTable rows={recent} />
      </section>
    </>
  );
}

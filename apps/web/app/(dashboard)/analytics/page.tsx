import Link from "next/link";
import { connection } from "next/server";
import { ExternalLink } from "lucide-react";
import { posts } from "@reels/db";
import { GroupChart, ViewsChart } from "@/components/charts";
import { FilterBar, SegmentedParam } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { RefreshMetrics } from "@/components/refresh-metrics";
import { StatCard } from "@/components/stat-card";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GROUPS, RANGES, getAnalytics, parseFilters } from "@/lib/analytics";
import { listSimulations } from "@/lib/data";
import { ago, platformName } from "@/lib/format";

const number = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const big = (n: number) => (n >= 10_000 ? compact.format(n) : number.format(n));
const percent = (n: number | null) => (n === null ? "-" : `${n.toFixed(0)}%`);

export default async function AnalyticsPage(props: PageProps<"/analytics">) {
  await connection();
  const f = parseFilters(await props.searchParams);
  const [data, sims] = await Promise.all([getAnalytics(f), listSimulations()]);
  const lastMeasured = data.rows.reduce<Date | null>((a, r) => (r.measuredAt && (!a || r.measuredAt > a) ? r.measuredAt : a), null);

  return (
    <>
      <PageHeader title="Analytics" description={`How published videos perform. Last measured ${ago(lastMeasured)}.`}>
        <RefreshMetrics />
      </PageHeader>

      <div className="space-y-6">
        <FilterBar
          filters={[
            {
              name: "range",
              label: "Published",
              icon: "calendar",
              value: f.range === "30" ? "" : f.range,
              options: Object.entries(RANGES).map(([value, label]) => ({ value: value === "30" ? "" : value, label })),
            },
            { name: "sim", label: "Simulation", value: f.sim ?? "", options: [{ value: "", label: "All" }, ...sims.map((s) => ({ value: s.id, label: s.name }))] },
            {
              name: "platform",
              label: "Platform",
              value: f.platform ?? "",
              options: [{ value: "", label: "All" }, ...posts.platform.enumValues.map((p) => ({ value: p, label: platformName(p) }))],
            },
            {
              name: "clip",
              label: "Clip",
              value: f.clip ?? "",
              options: [
                { value: "", label: "Any" },
                { value: "with", label: "With clip" },
                { value: "without", label: "No clip" },
              ],
            },
          ]}
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Posts" value={number.format(data.totals.posts)} />
          <StatCard label="Views" value={big(data.totals.views)} />
          <StatCard label="Average views per post" value={big(data.totals.avgViews)} />
          <StatCard label="Average watched" value={percent(data.totals.avgViewPercent)} hint="Share of each video viewers watched" />
        </div>

        {data.totals.posts === 0 ? (
          <Card className="items-center border-dashed py-12 text-center text-sm text-muted-foreground">
            No published posts match these filters. Post a finished render from its page, and its numbers show up here within the hour.
          </Card>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-5">
              <Card className="lg:col-span-3">
                <CardHeader>
                  <CardDescription>Total views</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">{number.format(data.totals.views)}</CardTitle>
                </CardHeader>
                <CardContent className="px-3">
                  <ViewsChart points={data.daily} />
                </CardContent>
              </Card>
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardDescription>Average views per post</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">{number.format(data.totals.avgViews)}</CardTitle>
                  <CardAction>
                    <SegmentedParam
                      name="group"
                      value={f.group}
                      fallback="sim"
                      options={Object.entries(GROUPS).map(([value, l]) => ({ value, label: value === "clip" ? "Clip" : l }))}
                    />
                  </CardAction>
                </CardHeader>
                <CardContent className="px-3">
                  <GroupChart rows={data.byGroup} />
                </CardContent>
              </Card>
            </div>

            <Card className="py-0">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Post</TableHead>
                    <TableHead>Simulation</TableHead>
                    <TableHead>Platform</TableHead>
                    <TableHead>Clip</TableHead>
                    {["Views", "Likes", "Comments", "Shares", "Watched"].map((h) => (
                      <TableHead key={h} className="text-right">{h}</TableHead>
                    ))}
                    <TableHead className="pr-5 text-right">Published</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="tabular-nums">
                  {data.rows.map((r) => (
                    <TableRow key={r.id} className="group">
                      <TableCell className="max-w-72 pl-5">
                        {r.deleted ? (
                          <span className="block truncate font-medium">{r.title}</span>
                        ) : (
                          <Link href={`/renders/${r.renderId}`} className="block truncate font-medium group-hover:text-primary">{r.title}</Link>
                        )}
                        {r.url && (
                          <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                            <span className="truncate">{r.url.replace("https://www.", "")}</span>
                            <ExternalLink className="size-3 shrink-0" />
                          </a>
                        )}
                      </TableCell>
                      <TableCell>{r.sim}</TableCell>
                      <TableCell>{platformName(r.platform)}</TableCell>
                      <TableCell className="text-muted-foreground">{r.clip ? "Yes" : "None"}</TableCell>
                      <TableCell className="text-right font-medium">{number.format(r.views)}</TableCell>
                      <TableCell className="text-right">{number.format(r.likes)}</TableCell>
                      <TableCell className="text-right">{number.format(r.comments)}</TableCell>
                      <TableCell className="text-right">{number.format(r.shares)}</TableCell>
                      <TableCell className="text-right">{percent(r.avgViewPercent)}</TableCell>
                      <TableCell className="pr-5 text-right text-muted-foreground">{ago(r.publishedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

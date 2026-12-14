import Link from "next/link";
import { connection } from "next/server";
import { posts } from "@reels/db";
import { BarChart, LineChart } from "@/components/charts";
import { FilterBar } from "@/components/filter-bar";
import { GROUPS, RANGES, getAnalytics, parseFilters } from "@/lib/analytics";
import { listSimulations } from "@/lib/data";
import { ago } from "@/lib/format";
import { refresh } from "./actions";

const number = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const big = (n: number) => (n >= 10_000 ? compact.format(n) : number.format(n));
const percent = (n: number | null) => (n === null ? "-" : `${n.toFixed(0)}%`);
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function AnalyticsPage(props: PageProps<"/analytics">) {
  await connection();
  const f = parseFilters(await props.searchParams);
  const [data, sims] = await Promise.all([getAnalytics(f), listSimulations()]);
  const lastMeasured = data.rows.reduce<Date | null>((a, r) => (r.measuredAt && (!a || r.measuredAt > a) ? r.measuredAt : a), null);

  const stats = [
    { label: "Posts", value: number.format(data.totals.posts) },
    { label: "Views", value: big(data.totals.views) },
    { label: "Average views per post", value: big(data.totals.avgViews) },
    { label: "Average watched", value: percent(data.totals.avgViewPercent) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Analytics</h1>
        <form action={refresh} className="flex items-center gap-3 text-xs text-muted">
          <span>Last measured {ago(lastMeasured)}</span>
          <button className="rounded-md border border-line px-3 py-1.5 text-sm text-zinc-100 hover:border-accent">Refresh now</button>
        </form>
      </div>

      <FilterBar
        filters={[
          { name: "range", label: "Published", value: f.range, options: Object.entries(RANGES).map(([value, label]) => ({ value, label })) },
          {
            name: "sim",
            label: "Simulation",
            value: f.sim ?? "",
            options: [{ value: "", label: "All" }, ...sims.map((s) => ({ value: s.id, label: s.name }))],
          },
          {
            name: "platform",
            label: "Platform",
            value: f.platform ?? "",
            options: [{ value: "", label: "All" }, ...posts.platform.enumValues.map((p) => ({ value: p, label: label(p) }))],
          },
          {
            name: "clip",
            label: "Clip on top",
            value: f.clip ?? "",
            options: [
              { value: "", label: "Any" },
              { value: "with", label: "With clip" },
              { value: "without", label: "No clip" },
            ],
          },
        ]}
      />

      <div className="grid grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-panel p-5">
            <div className="text-sm text-muted">{s.label}</div>
            <div className="mt-1 text-3xl font-semibold">{s.value}</div>
          </div>
        ))}
      </div>

      {data.totals.posts === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">
          No published posts match these filters. Post a finished render from its page, and its numbers show up here within the hour.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-5 gap-4">
            <section className="col-span-3 space-y-3 rounded-xl border border-line bg-panel p-5">
              <h2 className="font-medium">Total views</h2>
              <LineChart points={data.daily} label="Total views per day across the posts shown" />
            </section>
            <section className="col-span-2 space-y-3 rounded-xl border border-line bg-panel p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-medium">Average views per post</h2>
                <FilterBar
                  filters={[
                    {
                      name: "group",
                      label: "",
                      value: f.group,
                      options: Object.entries(GROUPS).map(([value, label]) => ({ value, label: `By ${label.toLowerCase()}` })),
                    },
                  ]}
                />
              </div>
              <BarChart
                rows={data.byGroup.map((g) => ({ label: g.label, value: g.avgViews, posts: g.posts }))}
                label={`Average views per post by ${GROUPS[f.group].toLowerCase()}`}
              />
            </section>
          </div>

          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-panel text-left text-muted">
                <tr>
                  {["Post", "Simulation", "Platform", "Clip", "Views", "Likes", "Comments", "Shares", "Watched", "Published"].map((h, i) => (
                    <th key={h} className={`px-4 py-2.5 font-normal ${i >= 4 && i <= 8 ? "text-right" : ""}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {data.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-panel/60">
                    <td className="max-w-64 px-4 py-3">
                      <Link href={`/renders/${r.renderId}`} className="block truncate font-medium hover:text-accent">{r.title}</Link>
                      {r.url && (
                        <a href={r.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-muted hover:text-accent">
                          {r.url}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">{r.sim}</td>
                    <td className="px-4 py-3">{label(r.platform)}</td>
                    <td className="px-4 py-3">{r.clip ? "Yes" : "-"}</td>
                    <td className="px-4 py-3 text-right">{number.format(r.views)}</td>
                    <td className="px-4 py-3 text-right">{number.format(r.likes)}</td>
                    <td className="px-4 py-3 text-right">{number.format(r.comments)}</td>
                    <td className="px-4 py-3 text-right">{number.format(r.shares)}</td>
                    <td className="px-4 py-3 text-right">{percent(r.avgViewPercent)}</td>
                    <td className="px-4 py-3 text-muted">{ago(r.publishedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

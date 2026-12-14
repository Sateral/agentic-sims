import Link from "next/link";
import { connection } from "next/server";
import { listRenders, renderCounts } from "@/lib/data";
import { RenderTable } from "@/components/render-table";
import { AutoRefresh } from "@/components/auto-refresh";

export default async function Overview() {
  await connection();
  const [counts, recent] = await Promise.all([renderCounts(), listRenders(8)]);
  const active = (counts.queued ?? 0) + (counts.rendering ?? 0);
  const stats = [
    { label: "Videos rendered", value: counts.done ?? 0 },
    { label: "In progress", value: active },
    { label: "Failed", value: counts.failed ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <AutoRefresh active={active > 0} />
      <h1 className="text-xl font-semibold">Overview</h1>
      <div className="grid grid-cols-3 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-panel p-5">
            <div className="text-sm text-muted">{s.label}</div>
            <div className="mt-1 text-3xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-medium">Recent renders</h2>
          <Link href="/renders" className="text-sm text-accent hover:underline">
            All renders
          </Link>
        </div>
        <RenderTable rows={recent} />
      </section>
    </div>
  );
}

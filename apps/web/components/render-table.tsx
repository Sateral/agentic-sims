import Link from "next/link";
import type { Render } from "@reels/db";
import { ago, seconds } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { ProgressBar } from "./progress-bar";

export function RenderTable({ rows }: { rows: { render: Render; posts: number }[] }) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">No renders yet.</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full text-sm">
        <thead className="bg-panel text-left text-muted">
          <tr>
            {["Simulation", "Seed", "Status", "Length", "Clip", "Posts", "Created"].map((h) => (
              <th key={h} className="px-4 py-2.5 font-normal">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ render: r, posts }) => (
            <tr key={r.id} className="hover:bg-panel/60">
              <td className="px-4 py-3">
                <Link href={`/renders/${r.id}`} className="font-medium hover:text-accent">{r.sim}</Link>
                {r.hook && <div className="truncate text-xs text-muted">{r.hook}</div>}
              </td>
              <td className="px-4 py-3 tabular-nums">{r.seed ?? "auto"}</td>
              <td className="w-48 px-4 py-3">
                {r.status === "rendering" ? (
                  <div className="space-y-1">
                    <ProgressBar value={r.progress} />
                    <div className="text-xs text-muted tabular-nums">{Math.round(r.progress * 100)}%</div>
                  </div>
                ) : (
                  <StatusBadge status={r.status} />
                )}
              </td>
              <td className="px-4 py-3 tabular-nums">{seconds(r.durationSeconds)}</td>
              <td className="px-4 py-3">{r.clip ? "Yes" : "-"}</td>
              <td className="px-4 py-3 tabular-nums">{posts}</td>
              <td className="px-4 py-3 text-muted">{ago(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

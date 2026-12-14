import { connection } from "next/server";
import { listSimulations } from "@/lib/data";
import { ago } from "@/lib/format";

export default async function SimulationsPage() {
  await connection();
  const sims = await listSimulations();
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Simulations</h1>
      <p className="text-sm text-muted">
        Every folder in <code>simulations/</code> appears here after the worker starts. Add a folder to add a simulation.
      </p>
      <div className="grid grid-cols-2 gap-4">
        {sims.map((s) => (
          <div key={s.id} className="space-y-2 rounded-xl border border-line bg-panel p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-medium">{s.name}</h2>
              <code className="text-xs text-muted">{s.id}</code>
            </div>
            {s.description && <p className="text-sm text-muted">{s.description}</p>}
            <div className="text-xs text-muted">
              {Object.keys(s.defaults).length} parameters · synced {ago(s.updatedAt)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

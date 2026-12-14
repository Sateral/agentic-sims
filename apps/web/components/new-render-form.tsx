"use client";

import { useActionState, useState } from "react";
import type { Simulation } from "@reels/db";
import { createRender, type FormState } from "@/app/renders/actions";

const field = "w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export function NewRenderForm({ sims }: { sims: Pick<Simulation, "id" | "name" | "paramsSchema" | "defaults">[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createRender, {});
  const [simId, setSimId] = useState(sims[0]?.id ?? "");
  const sim = sims.find((s) => s.id === simId);
  const properties = Object.entries((sim?.paramsSchema.properties ?? {}) as Record<string, { type?: string; description?: string }>);

  if (sims.length === 0) {
    return <p className="text-sm text-muted">No simulations yet. Start the worker once (npm run worker) to publish them.</p>;
  }

  return (
    <form action={action} className="space-y-5 rounded-xl border border-line bg-panel p-5">
      <div className="grid grid-cols-3 gap-4">
        <label className="space-y-1 text-sm">
          <span className="text-muted">Simulation</span>
          <select name="sim" value={simId} onChange={(e) => setSimId(e.target.value)} className={field}>
            {sims.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted">Seed</span>
          <input name="seed" inputMode="numeric" placeholder="auto (ends in 25-55 s)" className={field} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted">Clip on top (optional)</span>
          <input name="clip" placeholder="path to a video file" className={field} />
        </label>
      </div>

      {properties.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-muted hover:text-zinc-100">Parameters (blank = default or per-seed variation)</summary>
          <div className="mt-3 grid grid-cols-4 gap-3">
            {properties.map(([key, prop]) => (
              <label key={`${simId}.${key}`} className="space-y-1 text-xs" title={prop.description}>
                <span className="text-muted">{key}</span>
                {prop.type === "boolean" ? (
                  <select name={`param.${key}`} defaultValue="" className={field}>
                    <option value="">default</option>
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <input name={`param.${key}`} placeholder={String(sim?.defaults[key] ?? "")} className={field} />
                )}
              </label>
            ))}
          </div>
        </details>
      )}

      <div className="flex items-center gap-4">
        <button disabled={pending} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-bg disabled:opacity-60">
          {pending ? "Queueing..." : "Render video"}
        </button>
        {state.error && <span className="text-sm text-rose-300">{state.error}</span>}
      </div>
    </form>
  );
}

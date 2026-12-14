"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

interface Filter {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
}

/** One row of selects above the charts; each change updates the URL, which re-renders the page. */
export function FilterBar({ filters }: { filters: Filter[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function set(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-end gap-3" data-pending={pending || undefined}>
      {filters.map((f) => (
        <label key={f.name} className="space-y-1 text-xs text-muted">
          <span>{f.label}</span>
          <select
            value={f.value}
            onChange={(e) => set(f.name, e.target.value)}
            className="block rounded-md border border-line bg-panel px-3 py-2 text-sm text-zinc-100 outline-none focus:border-accent"
          >
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

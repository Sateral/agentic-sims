"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { CalendarDays } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Option {
  value: string;
  label: string;
}

/** Changing a filter rewrites the URL; the server page re-renders with the new slice. */
function useParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (name: string, value: string, fallback = "") => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(name, value);
    else next.delete(name);
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return { set, pending };
}

const ALL = "_all";

/** One row of selects above the charts. An empty value means "all". */
export function FilterBar({ filters }: { filters: { name: string; label: string; value: string; options: Option[]; icon?: "calendar" }[] }) {
  const { set, pending } = useParam();
  return (
    <div className="flex flex-wrap items-center gap-2 transition-opacity data-[pending]:opacity-60" data-pending={pending || undefined}>
      {filters.map((f) => (
        <Select key={f.name} value={f.value || ALL} onValueChange={(v) => set(f.name, v === ALL ? "" : v)}>
          <SelectTrigger size="sm" aria-label={f.label} className="min-w-36 bg-card">
            {f.icon === "calendar" && <CalendarDays />}
            <span className="text-muted-foreground">{f.label}:</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {f.options.map((o) => (
              <SelectItem key={o.value || ALL} value={o.value || ALL}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}

/** Segmented switch (Weekly / Monthly style) bound to one URL parameter. */
export function SegmentedParam({ name, value, fallback, options }: { name: string; value: string; fallback: string; options: Option[] }) {
  const { set } = useParam();
  return (
    <Tabs value={value} onValueChange={(v) => set(name, v, fallback)}>
      <TabsList className="h-8">
        {options.map((o) => (
          <TabsTrigger key={o.value} value={o.value} className="px-2.5 text-xs">{o.label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

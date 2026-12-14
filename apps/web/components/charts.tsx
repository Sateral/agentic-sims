"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const full = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const tick = (n: number) => (n >= 10_000 ? compact.format(n) : full.format(n));
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

const viewsConfig = { views: { label: "Views", color: "var(--chart-1)" } } satisfies ChartConfig;

/** Total views per day: a 2px line over a faint wash, crosshair tooltip. */
export function ViewsChart({ points }: { points: { day: string; views: number }[] }) {
  return (
    <ChartContainer config={viewsConfig} className="aspect-auto h-64 w-full">
      <AreaChart data={points} margin={{ left: 4, right: 12, top: 8 }}>
        <defs>
          <linearGradient id="views-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-views)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--color-views)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={10} minTickGap={32} tickFormatter={dayLabel} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={tick} />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
          content={<ChartTooltipContent indicator="line" labelFormatter={(d) => dayLabel(String(d))} />}
        />
        <Area
          dataKey="views"
          type="monotone"
          stroke="var(--color-views)"
          strokeWidth={2}
          fill="url(#views-fill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const avgConfig = { avgViews: { label: "Average views", color: "var(--chart-1)" } } satisfies ChartConfig;

/** Average views per post for each group: rounded columns over a muted track, value on the cap. */
export function GroupChart({ rows }: { rows: { label: string; avgViews: number; posts: number }[] }) {
  return (
    <ChartContainer config={avgConfig} className="aspect-auto h-64 w-full">
      <BarChart data={rows} margin={{ top: 24, left: 4, right: 4 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={10} interval={0} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              hideIndicator
              labelFormatter={(label, payload) => {
                const posts = payload?.[0]?.payload?.posts ?? 0;
                return `${label} · ${posts} post${posts === 1 ? "" : "s"}`;
              }}
            />
          }
        />
        <Bar
          dataKey="avgViews"
          fill="var(--color-avgViews)"
          radius={8}
          maxBarSize={56}
          background={{ fill: "var(--muted)", radius: 8 }}
        >
          <LabelList dataKey="avgViews" position="top" offset={8} className="fill-foreground" fontSize={12} formatter={(v) => tick(Number(v))} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

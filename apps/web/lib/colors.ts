/** Fixed series order (dataviz validated on the dark card surface); a simulation keeps its color by its place in the list. */
export const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
export const simColor = (index: number) => SERIES[index % SERIES.length];

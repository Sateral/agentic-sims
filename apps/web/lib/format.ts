export function seconds(s: number | null | undefined): string {
  if (s == null) return "-";
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m}m ${r}s` : `${s.toFixed(1)} s`;
}

export function bytes(n: number | null | undefined): string {
  if (n == null) return "-";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`;
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function ago(date: Date | null | undefined): string {
  if (!date) return "-";
  const diff = (date.getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of units) if (Math.abs(diff) >= size) return relative.format(Math.round(diff / size), unit);
  return "just now";
}

const PLATFORMS: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };
export const platformName = (p: string) => PLATFORMS[p] ?? p;

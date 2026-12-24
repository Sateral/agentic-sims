/** Reads repeated `--param key=value` options, turning numbers and true/false into values. */
export function parseParam(raw: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const item of raw) {
    const eq = item.indexOf("=");
    if (eq < 1) throw new Error(`--param expects key=value, got "${item}"`);
    const value = item.slice(eq + 1);
    const num = Number(value);
    out[item.slice(0, eq)] = value === "true" ? true : value === "false" ? false : Number.isFinite(num) && value !== "" ? num : value;
  }
  return out;
}

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

let loaded = false;

/**
 * Loads the nearest .env walking up from the working directory (repo root for scripts,
 * apps/web for the dashboard). Variables already set in the environment win.
 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    const file = join(dir, ".env");
    if (existsSync(file)) return process.loadEnvFile(file);
    if (dirname(dir) === dir) return;
  }
}

/** Pooled URL for short queries; direct URL for migrations and the job queue. */
export function databaseUrl(kind: "pooled" | "direct" = "pooled"): string {
  loadEnv();
  const url = kind === "direct" ? process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL : process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  return url;
}

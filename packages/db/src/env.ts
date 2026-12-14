import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Loads the repo-root .env into process.env (existing variables win). */
export function loadEnv(): void {
  const file = fileURLToPath(new URL("../../../.env", import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}

/** Pooled URL for short queries; direct URL for migrations and the job queue. */
export function databaseUrl(kind: "pooled" | "direct" = "pooled"): string {
  loadEnv();
  const url = kind === "direct" ? (process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL) : process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  return url;
}

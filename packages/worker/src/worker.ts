import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { engineVersions } from "@reels/core/version";
import { REPO_ROOT } from "@reels/renderer";
import { connect } from "./dashboard";
import { work } from "./job";

const env = join(REPO_ROOT, ".env");
if (existsSync(env)) process.loadEnvFile(env);
const { DASHBOARD_URL, WORKER_KEY } = process.env;
if (!DASHBOARD_URL || !WORKER_KEY) {
  console.error("Set DASHBOARD_URL and WORKER_KEY in .env (see README).");
  process.exit(1);
}
const dashboard = connect(DASHBOARD_URL, WORKER_KEY);
// Taken once, at the start, like the simulation code this process has loaded.
const versions = engineVersions(REPO_ROOT);

const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping.signal.aborted) process.exit(1); // asked twice
    console.log("Stopping...");
    stopping.abort();
  });
}

/** Asks often while there is work around, and less once it has been quiet, as every call wakes the database. */
const pause = (idleSince: number) => (Date.now() - idleSince < 10 * 60_000 ? 10_000 : 30_000);

let idleSince = Date.now();
let state = "";
const say = (now: string) => now !== state && console.log((state = now));
while (!stopping.signal.aborted) {
  try {
    const job = await dashboard("claim", { versions });
    say(`Connected to ${DASHBOARD_URL}. Waiting for renders (Ctrl+C to stop).`);
    if (job) {
      await work(job, dashboard, stopping.signal);
      idleSince = Date.now();
      continue;
    }
  } catch (err) {
    say(`Problem with ${DASHBOARD_URL}: ${err instanceof Error ? err.message : err} (trying again until it works)`);
  }
  await sleep(pause(idleSince), undefined, { signal: stopping.signal }).catch(() => {});
}
process.exit(0);

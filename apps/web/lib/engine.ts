import "server-only";

// Next.js replaces this expression with the value from next.config.ts, so it has to be written out in full.
const versions = JSON.parse(process.env.ENGINE_VERSIONS!) as Record<string, string>;

/** Version of the code this dashboard was built with for one simulation. */
export function engineVersion(sim: string): string {
  return versions[sim];
}

/** Whether a machine has the same code as this dashboard for every simulation. */
export function sameEngine(there: Record<string, string>): boolean {
  return Object.entries(versions).every(([sim, version]) => there[sim] === version);
}

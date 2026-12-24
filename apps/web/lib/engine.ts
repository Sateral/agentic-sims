import "server-only";

// Next.js replaces this expression with the value from next.config.ts, so it has to be written out in full.
const versions = JSON.parse(process.env.ENGINE_VERSIONS!) as Record<string, string>;

/** Version of the code this dashboard was built with for one simulation. */
export function engineVersion(sim: string): string {
  return versions[sim];
}

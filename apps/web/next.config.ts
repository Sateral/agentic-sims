import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { engineVersions } from "@reels/core/version";

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@reels/audio", "@reels/casting", "@reels/core", "@reels/db", "@reels/drawing", "@reels/platforms", "@reels/player", "@reels/services", "@reels/storage", "@reels/tunes"],
  // Server-only Node libraries are loaded as-is rather than bundled.
  serverExternalPackages: ["pg", "@googleapis/youtube"],
  // Fixed when the dashboard is built, as the source files are not there afterwards.
  env: { ENGINE_VERSIONS: JSON.stringify(engineVersions(fileURLToPath(new URL("../..", import.meta.url)))) },
};

export default config;

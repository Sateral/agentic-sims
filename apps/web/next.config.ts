import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@reels/core", "@reels/db", "@reels/platforms", "@reels/worker"],
  // Server-only Node libraries are loaded as-is rather than bundled.
  serverExternalPackages: ["pg", "pg-boss", "@googleapis/youtube"],
};

export default config;

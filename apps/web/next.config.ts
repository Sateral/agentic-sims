import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@reels/db", "@reels/worker"],
  // Native Postgres drivers stay as plain Node modules.
  serverExternalPackages: ["pg", "pg-boss"],
};

export default config;

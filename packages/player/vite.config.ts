import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root,
  server: {
    // Simulations live outside this package.
    fs: { allow: [fileURLToPath(new URL("../..", import.meta.url))] },
  },
  logLevel: "warn",
});

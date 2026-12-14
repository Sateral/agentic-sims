import { defineConfig } from "drizzle-kit";
import { loadEnv } from "./src/env";

loadEnv();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  // v2 tables live in their own schema, so the legacy Prisma tables in public are untouched.
  schemaFilter: ["reels"],
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL! },
});

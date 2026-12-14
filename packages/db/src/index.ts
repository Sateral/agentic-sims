import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { databaseUrl } from "./env";

export * from "./schema";
export { databaseUrl, loadEnv } from "./env";

export type Db = NodePgDatabase<typeof schema>;

let instance: Db | undefined;

/** Shared Drizzle client (lazy, one pool per process). */
export function db(): Db {
  instance ??= drizzle({ connection: { connectionString: databaseUrl("pooled"), max: 5 }, schema, casing: "snake_case" });
  return instance;
}

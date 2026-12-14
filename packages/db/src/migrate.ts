import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { databaseUrl } from "./env";

const client = drizzle({ connection: databaseUrl("direct") });
await migrate(client, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
await client.$client.end();
console.log("Database is up to date.");

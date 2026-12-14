import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, simulations } from "@reels/db";
import { discoverSimulations } from "@reels/renderer";

/** Publishes every simulation folder to the catalog table, so the dashboard can list them and build forms. */
export async function syncCatalog(): Promise<string[]> {
  const found = await discoverSimulations();
  const rows = [...found.values()].map(({ def }) => ({
    id: def.id,
    name: def.name,
    description: def.description ?? null,
    paramsSchema: z.toJSONSchema(def.params, { io: "input" }) as Record<string, unknown>,
    defaults: def.params.parse({}) as Record<string, unknown>,
    updatedAt: new Date(),
  }));
  if (rows.length === 0) return [];
  await db()
    .insert(simulations)
    .values(rows)
    .onConflictDoUpdate({
      target: simulations.id,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        paramsSchema: sql`excluded.params_schema`,
        defaults: sql`excluded.defaults`,
        updatedAt: sql`excluded.updated_at`,
      },
    });
  return rows.map((r) => r.id);
}

"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, simulations } from "@reels/db";
import { revalidatePath } from "next/cache";
import { enqueueRender, retryRender } from "@reels/worker";

export interface FormState {
  error?: string;
}

interface JsonSchemaProperty {
  type?: "number" | "integer" | "boolean" | "string";
}

/** Queues a render from the dashboard form. Blank fields keep the simulation's defaults. */
export async function createRender(_prev: FormState, form: FormData): Promise<FormState> {
  const simId = String(form.get("sim") ?? "");
  const [sim] = await db().select().from(simulations).where(eq(simulations.id, simId));
  if (!sim) return { error: "Choose a simulation." };

  const rawSeed = String(form.get("seed") ?? "").trim();
  const seed = rawSeed === "" ? null : Number(rawSeed);
  if (seed !== null && !Number.isInteger(seed)) return { error: "Seed must be a whole number, or blank for auto." };

  const properties = (sim.paramsSchema.properties ?? {}) as Record<string, JsonSchemaProperty>;
  const params: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(properties)) {
    const raw = form.get(`param.${key}`);
    if (raw === null || String(raw).trim() === "") continue;
    if (prop.type === "number" || prop.type === "integer") {
      const n = Number(raw);
      if (!Number.isFinite(n)) return { error: `${key} must be a number.` };
      params[key] = n;
    } else if (prop.type === "boolean") {
      params[key] = raw === "true";
    } else {
      params[key] = String(raw);
    }
  }

  const clip = String(form.get("clip") ?? "").trim() || null;
  const render = await enqueueRender({ sim: sim.id, seed, params, clip });
  redirect(`/renders/${render.id}`);
}

export async function retry(renderId: string): Promise<void> {
  await retryRender(renderId);
  revalidatePath(`/renders/${renderId}`);
}

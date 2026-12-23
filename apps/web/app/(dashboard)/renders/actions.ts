"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, renders } from "@reels/db";
import { revalidatePath } from "next/cache";
import { endingOf } from "@reels/core";
import { deleteRenders, enqueuePost, enqueueRender, retryRender } from "@reels/worker";
import { simulationDefs } from "@/lib/simulations";

export interface FormState {
  error?: string;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Queues a render, after playing it through once to be sure it works. */
export async function createRender(req: { sim: string; seed: number; params: Record<string, unknown> }): Promise<FormState> {
  const def = simulationDefs.get(req.sim);
  if (!def) return { error: "Choose a simulation." };
  if (!Number.isInteger(req.seed)) return { error: "Seed must be a whole number." };
  try {
    if (!endingOf(def, req.seed, req.params)) return { error: "This seed never finishes in time. Try another one." };
  } catch (err) {
    return { error: message(err, "These settings do not work together.") };
  }
  const render = await enqueueRender({ sim: def.id, seed: req.seed, params: req.params });
  redirect(`/renders/${render.id}`);
}

export async function deleteRender(renderId: string, leavePage: boolean): Promise<FormState> {
  try {
    await deleteRenders([renderId]);
  } catch (err) {
    return { error: message(err, "Could not delete this render") };
  }
  revalidatePath("/", "layout");
  if (leavePage) redirect("/renders");
  return {};
}

export async function deleteFailedRenders(): Promise<FormState> {
  const failed = await db().select({ id: renders.id }).from(renders).where(and(eq(renders.status, "failed"), isNull(renders.deletedAt)));
  try {
    await deleteRenders(failed.map((r) => r.id));
  } catch (err) {
    return { error: message(err, "Could not delete the failed renders") };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function retry(renderId: string): Promise<void> {
  await retryRender(renderId);
  revalidatePath(`/renders/${renderId}`);
}

const PRIVACY = ["private", "unlisted", "public"] as const;

export async function postToYouTube(renderId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const title = String(form.get("title") ?? "").trim();
  if (!title) return { error: "Add a title." };
  const privacy = PRIVACY.find((p) => p === form.get("privacy")) ?? "private";
  try {
    await enqueuePost({
      renderId,
      platform: "youtube",
      title,
      description: String(form.get("description") ?? "").trim() || undefined,
      privacy,
    });
  } catch (err) {
    return { error: message(err, "Could not queue the upload") };
  }
  revalidatePath(`/renders/${renderId}`);
  return {};
}

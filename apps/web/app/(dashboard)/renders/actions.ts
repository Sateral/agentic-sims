"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { endingOf } from "@reels/casting";
import { makeRecipe, type Recipe } from "@reels/core";
import * as services from "@reels/services";
import { engineVersion } from "@/lib/engine";
import { simulationDefs, storedRecipe } from "@/lib/simulations";

export interface FormState {
  error?: string;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Queues a new render from what someone chose in the form. */
export async function createRender(req: { sim: string; seed: number; params: Record<string, unknown> }): Promise<FormState> {
  const def = simulationDefs.get(req.sim);
  if (!def) return { error: "Choose a simulation." };
  if (!Number.isInteger(req.seed)) return { error: "Seed must be a whole number." };
  let recipe: Recipe;
  try {
    recipe = makeRecipe(def, req.seed, req.params);
  } catch (err) {
    return { error: message(err, "These settings do not work together.") };
  }
  return queue(recipe, req.params);
}

/** Queues a new render and shows it, after playing it through once to be sure it works. */
async function queue(recipe: Recipe, overrides: Record<string, unknown>): Promise<FormState> {
  if (!endingOf(simulationDefs.get(recipe.sim)!, recipe.seed, recipe.params)) return { error: "This seed never finishes in time. Try another one." };
  const render = await services.queueRender({ recipe, overrides, engineVersion: engineVersion(recipe.sim) });
  redirect(`/renders/${render.id}`);
}

export async function deleteRender(renderId: string, leavePage: boolean): Promise<FormState> {
  try {
    await services.deleteRenders([renderId]);
  } catch (err) {
    return { error: message(err, "Could not delete this render") };
  }
  revalidatePath("/", "layout");
  if (leavePage) redirect("/renders");
  return {};
}

export async function deleteFailedRenders(): Promise<FormState> {
  try {
    await services.deleteFailedRenders();
  } catch (err) {
    return { error: message(err, "Could not delete the failed renders") };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function retry(renderId: string): Promise<FormState> {
  const found = await services.getRender(renderId);
  if (!found) return { error: "This render was deleted." };
  const recipe = storedRecipe(found.render);
  if (!recipe) return { error: "This render cannot be made any more. Start a new one." };
  try {
    await services.retryRender(renderId, recipe, engineVersion(recipe.sim));
  } catch (err) {
    return { error: message(err, "Could not queue this render") };
  }
  revalidatePath(`/renders/${renderId}`);
  return {};
}

/** Makes a video that is no longer stored once more, as a new render: the old one stays as it was posted. */
export async function renderAgain(renderId: string): Promise<FormState> {
  const found = await services.getRender(renderId);
  const recipe = found && storedRecipe(found.render);
  if (!found || !recipe) return { error: "This render cannot be made again. Start a new one." };
  return queue(recipe, found.render.overrides);
}

export async function postToYouTube(renderId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const title = String(form.get("title") ?? "").trim();
  if (!title) return { error: "Add a title." };
  const privacy = services.PRIVACY.find((p) => p === form.get("privacy")) ?? "private";
  try {
    const post = await services.queuePost({
      renderId,
      platform: "youtube",
      title,
      description: String(form.get("description") ?? "").trim() || undefined,
      privacy,
    });
    // Goes on after the page has its answer. If it is cut off, the hourly upkeep settles it.
    after(() => services.publishPost(post.id));
  } catch (err) {
    return { error: message(err, "Could not start the upload") };
  }
  revalidatePath(`/renders/${renderId}`);
  return {};
}

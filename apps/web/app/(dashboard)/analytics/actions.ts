"use server";

import { revalidatePath } from "next/cache";
import { collectMetrics } from "@reels/platforms";
import type { FormState } from "../renders/actions";

/** Reads view counts from YouTube: every post with `force`, otherwise only the ones that are due. */
export async function measure(force: boolean): Promise<FormState> {
  try {
    if ((await collectMetrics(force)) > 0) revalidatePath("/analytics");
    return {};
  } catch (err) {
    console.error("[metrics]", err);
    return { error: err instanceof Error ? err.message : "Could not reach YouTube" };
  }
}

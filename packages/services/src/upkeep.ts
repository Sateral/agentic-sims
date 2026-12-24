import { collectMetrics } from "./metrics";
import { finishCutOffPosts } from "./posts";
import { cleanUp } from "./storage";

/**
 * What must happen even when nobody has the dashboard open, once an hour. All of it in one call, as each call wakes
 * the database, which is only free for so many hours a month.
 */
export async function hourlyUpkeep(): Promise<{ ok: boolean }> {
  let ok = true;
  for (const task of [finishCutOffPosts, cleanUp, () => collectMetrics()]) {
    await task().catch((err) => {
      ok = false;
      console.error("[hourly]", err);
    });
  }
  return { ok };
}

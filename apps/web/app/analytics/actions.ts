"use server";

import { refreshMetrics } from "@reels/worker";

export async function refresh(): Promise<void> {
  await refreshMetrics();
}

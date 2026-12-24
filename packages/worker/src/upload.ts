import { openAsBlob } from "node:fs";
import type { WorkerAnswers } from "@reels/core/worker-api";

/** Sends a finished video to storage, trying as often as the link allows. */
export async function upload(file: string, link: WorkerAnswers["upload"]): Promise<void> {
  const body = await openAsBlob(file);
  for (let attempt = 1; ; attempt++) {
    let problem: string;
    try {
      const res = await fetch(link.url, { method: "PUT", headers: link.headers, body, signal: AbortSignal.timeout(5 * 60_000) });
      if (res.ok) return;
      problem = `HTTP ${res.status}`;
    } catch (err) {
      problem = err instanceof Error ? err.message : String(err);
    }
    if (attempt >= link.tries) throw new Error(`Could not upload the video to storage (${problem})`);
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
}

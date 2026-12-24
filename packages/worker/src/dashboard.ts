import type { WorkerAnswers, WorkerCall, WorkerRequest } from "@reels/core/worker-api";

/** An answer that means trying the same again is pointless. */
export class Refused extends Error {}

/** Calls the dashboard. While it cannot be reached or has a problem of its own, tries again, up to `tries` times. */
export function connect(url: string, key: string) {
  return async function call<C extends WorkerCall>(name: C, body: WorkerRequest<C>, tries = 1): Promise<WorkerAnswers[C]> {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(new URL(`/api/worker/${name}`, url), {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        });
        const answer = (await res.json().catch(() => null)) as WorkerAnswers[C] & { error?: string };
        if (res.ok) return answer;
        const problem = answer?.error ?? `The dashboard answered with HTTP ${res.status}`;
        throw res.status < 500 ? new Refused(problem) : new Error(problem);
      } catch (err) {
        if (err instanceof Refused || attempt >= tries) throw err;
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
  };
}

export type Dashboard = ReturnType<typeof connect>;

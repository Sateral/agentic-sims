import { workerCalls, type WorkerAnswers, type WorkerCall, type WorkerRequest } from "@reels/core/worker-api";
import { claimRender, failRender, finishRender, Refused, reportProgress, uploadLink } from "@reels/services";
import { sameString } from "@/lib/auth";

/** What each call does. */
const run: { [C in WorkerCall]: (request: WorkerRequest<C>) => Promise<WorkerAnswers[C] | void> } = {
  claim: claimRender,
  progress: reportProgress,
  upload: ({ lease, bytes }) => uploadLink(lease, bytes),
  done: finishRender,
  fail: failRender,
};

const isCall = (name: string): name is WorkerCall => Object.hasOwn(workerCalls, name);
const refuse = (status: number, error: string) => Response.json({ error }, { status });

/** The render machine's side door: the only way in for it, with its own key. See packages/core/src/worker-api.ts. */
export async function POST(req: Request, ctx: RouteContext<"/api/worker/[call]">) {
  const key = process.env.WORKER_KEY;
  if (!key) return refuse(401, "WORKER_KEY is not set on the dashboard (see README).");
  if (!sameString(req.headers.get("authorization") ?? "", `Bearer ${key}`)) return refuse(401, "WORKER_KEY differs from the dashboard's.");

  const { call } = await ctx.params;
  if (!isCall(call)) return refuse(404, "There is no such call.");
  const request = workerCalls[call].safeParse(await req.json().catch(() => null));
  if (!request.success) return refuse(400, "The worker and the dashboard speak different versions. Run git pull and npm install on the worker's PC.");
  try {
    return Response.json((await (run[call] as (request: unknown) => Promise<unknown>)(request.data)) ?? null);
  } catch (err) {
    if (err instanceof Refused) return refuse(409, err.message);
    console.error(`[worker ${call}]`, err);
    return refuse(500, "The dashboard ran into a problem. Its log says more.");
  }
}

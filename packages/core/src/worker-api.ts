import { z } from "zod";
import type { Recipe } from "./recipe";

/**
 * The five calls a render machine makes, as POST requests to /api/worker/<call> on the dashboard with the worker key.
 * This is all it knows of the dashboard. A lease proves which render a machine is working on.
 */
export const workerCalls = {
  /** Asks for work, with the version of each simulation's code this machine has. */
  claim: z.object({ versions: z.record(z.string(), z.string()) }),
  /** Says that the machine is still working, which keeps the render its own. */
  progress: z.object({ lease: z.uuid(), frames: z.int().min(0), totalFrames: z.int().min(1) }),
  /** Asks where to send the finished video. */
  upload: z.object({ lease: z.uuid(), bytes: z.int().min(1) }),
  /** Reports a finished render, once its video is uploaded. */
  done: z.object({
    lease: z.uuid(),
    frames: z.int().min(1),
    seconds: z.number(),
    finishTime: z.number().nullable(),
    renderSeconds: z.number(),
    /** When each kind of event happened, in seconds. */
    timeline: z.record(z.string(), z.array(z.number())),
    /** A small JPEG of one frame. */
    thumbnail: z.base64().max(500_000),
  }),
  /** Gives a render up. With `again`, it goes back in the queue, as nothing was wrong with it. */
  fail: z.object({ lease: z.uuid(), error: z.string(), again: z.boolean() }),
};

export type WorkerCall = keyof typeof workerCalls;
export type WorkerRequest<C extends WorkerCall> = z.infer<(typeof workerCalls)[C]>;

export interface WorkerAnswers {
  /** Null when there is nothing to do. */
  claim: { lease: string; id: string; recipe: Recipe } | null;
  /** `stop` when the render was deleted, or given to another machine after this one was silent for too long. */
  progress: { stop: boolean };
  /** A PUT request to make with exactly these headers, at most `tries` times. */
  upload: { url: string; headers: Record<string, string>; tries: number };
  done: null;
  fail: null;
}

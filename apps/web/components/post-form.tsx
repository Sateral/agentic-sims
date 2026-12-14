"use client";

import { useActionState } from "react";
import { postToYouTube, type FormState } from "@/app/renders/actions";

const field = "w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export function PostForm({ renderId, defaultTitle }: { renderId: string; defaultTitle: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(postToYouTube.bind(null, renderId), {});
  return (
    <form action={action} className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <input name="title" defaultValue={defaultTitle} maxLength={100} required className={field} />
      <textarea name="description" rows={2} placeholder="Description (optional)" className={field} />
      <div className="flex items-center gap-3">
        <select name="privacy" defaultValue="private" className={`${field} w-auto`}>
          <option value="private">Private</option>
          <option value="unlisted">Unlisted</option>
          <option value="public">Public</option>
        </select>
        <button disabled={pending} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-bg disabled:opacity-60">
          {pending ? "Queueing..." : "Post to YouTube"}
        </button>
        {state.error && <span className="text-sm text-rose-300">{state.error}</span>}
      </div>
    </form>
  );
}

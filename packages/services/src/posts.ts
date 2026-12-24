import { count, eq } from "drizzle-orm";
import { db, posts, privacy, renders, type Post, type Privacy } from "@reels/db";
import { publishTo } from "./accounts";
import { sendPublishJob } from "./queue";

export const PLATFORMS = posts.platform.enumValues;
export const PRIVACY = privacy.enumValues;

export async function publishedCount(): Promise<number> {
  const [row] = await db().select({ n: count() }).from(posts).where(eq(posts.status, "published"));
  return row.n;
}

export type QueuePost = Pick<Post, "renderId" | "platform" | "title"> & { privacy: Privacy; description?: string };

/** Records a post (one per render per platform) and queues the upload. Re-posting a failed post reuses its row. */
export async function queuePost({ description, ...req }: QueuePost): Promise<Post> {
  const values = { ...req, description: description ?? null };
  const [row] = await db()
    .insert(posts)
    .values(values)
    .onConflictDoUpdate({
      target: [posts.renderId, posts.platform],
      set: { ...values, status: "queued", error: null },
      setWhere: eq(posts.status, "failed"),
    })
    .returning();
  if (!row) throw new Error(`This render already has a ${req.platform} post that is not failed`);
  try {
    await sendPublishJob(row.id, req.privacy);
  } catch (err) {
    await failPost(row.id, "Could not queue the upload. Try again.");
    throw err;
  }
  return row;
}

async function failPost(id: string, error: string): Promise<void> {
  await db().update(posts).set({ status: "failed", error }).where(eq(posts.id, id));
}

/** Uploads one queued post and records its link, or the error. `publish` is replaced in tests. */
export async function publishPost(postId: string, publish: typeof publishTo = publishTo): Promise<void> {
  const [row] = await db()
    .select({ post: posts, filePath: renders.filePath })
    .from(posts)
    .innerJoin(renders, eq(posts.renderId, renders.id))
    .where(eq(posts.id, postId));
  // Deleted while it waited, or this job already ran: an upload is never started twice for one request.
  if (!row || row.post.status !== "queued") return;
  const { post, filePath } = row;

  await db().update(posts).set({ status: "uploading", error: null }).where(eq(posts.id, postId));
  let sent: { id: string; url: string };
  try {
    if (!filePath) throw new Error("The render has no video file yet");
    sent = await publish(post.platform, { filePath, title: post.title, description: post.description ?? undefined, privacy: post.privacy ?? "private" });
  } catch (err) {
    await failPost(postId, err instanceof Error ? err.message : String(err));
    throw err;
  }
  // The video is out now. Forgetting that would invite posting it again, so try hard to save it.
  await persist(() =>
    db().update(posts).set({ status: "published", remoteId: sent.id, url: sent.url, publishedAt: new Date() }).where(eq(posts.id, postId)),
  ).catch((err) => {
    console.error(`[publish] ${sent.url} is published, but saving that failed. Do not post it again.`);
    throw err;
  });
  console.log(`[publish] ${post.platform}: ${sent.url}`);
}

async function persist(save: () => Promise<unknown>, attempts = 5): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await save();
      return;
    } catch (err) {
      if (i === attempts) throw err;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

import { and, count, eq, isNotNull, lt } from "drizzle-orm";
import { db, posts, privacy, renders, type Post, type Privacy } from "@reels/db";
import type { Published, Publisher } from "@reels/platforms";
import { publisherFor } from "./accounts";
import { cleanUp, readVideo } from "./storage";

export const PLATFORMS = posts.platform.enumValues;
export const PRIVACY = privacy.enumValues;

export async function publishedCount(): Promise<number> {
  const [row] = await db().select({ n: count() }).from(posts).where(eq(posts.status, "published"));
  return row.n;
}

export type QueuePost = Pick<Post, "renderId" | "platform" | "title"> & { privacy: Privacy; description?: string };

/** Records a post, one per render per platform, for `publishPost` to upload. Posting a failed one again reuses its row. */
export async function queuePost({ description, ...req }: QueuePost): Promise<Post> {
  const [video] = await db()
    .select({ id: renders.id })
    .from(renders)
    .where(and(eq(renders.id, req.renderId), eq(renders.status, "done"), isNotNull(renders.videoKey)));
  if (!video) throw new Error("This video is no longer stored. Render it again to post it.");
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
  return row;
}

/**
 * Uploads one queued post and records its link, or the error. Never posts a video twice: only one caller gets to
 * upload a queued post, and when an earlier try was cut off, the platform is first asked whether it has the video.
 * `connect` is replaced in tests.
 */
export async function publishPost(postId: string, connect: typeof publisherFor = publisherFor): Promise<void> {
  const [post] = await db()
    .update(posts)
    .set({ status: "uploading", startedAt: new Date(), error: null })
    .where(and(eq(posts.id, postId), eq(posts.status, "queued")))
    .returning();
  if (!post) return;
  await settle(post, async () => {
    const platform = await connect(post.platform);
    return (await earlierUpload(post, platform)) ?? (await upload(post, platform));
  });
}

/** Longer than any upload can take (functions on Vercel run for at most 5 minutes), so one older than this was cut off. */
const CUT_OFF_MS = 10 * 60_000;

/** Settles posts whose upload was cut off, by asking the platform, and starts the ones that never began. */
export async function finishCutOffPosts(connect: typeof publisherFor = publisherFor): Promise<void> {
  const before = new Date(Date.now() - CUT_OFF_MS);
  const cutOff = await db().select().from(posts).where(and(eq(posts.status, "uploading"), lt(posts.startedAt, before)));
  for (const post of cutOff) {
    await settle(post, async () => {
      const sent = await earlierUpload(post, await connect(post.platform));
      if (!sent) throw new Error("The upload was cut off and nothing was published. Post it again.");
      return sent;
    });
  }
  const waiting = await db().select({ id: posts.id }).from(posts).where(and(eq(posts.status, "queued"), lt(posts.createdAt, before)));
  for (const { id } of waiting) await publishPost(id, connect);
}

/** Records how an upload ended. */
async function settle(post: Post, upload: () => Promise<Published>): Promise<void> {
  let sent: Published;
  try {
    sent = await upload();
  } catch (err) {
    console.error(`[post ${post.id}]`, err);
    await db().update(posts).set({ status: "failed", error: err instanceof Error ? err.message : String(err) }).where(eq(posts.id, post.id));
    return;
  }
  // The video is out now. If saving that fails, the post stays "uploading" and `finishCutOffPosts` asks the platform.
  await db()
    .update(posts)
    .set({ status: "published", remoteId: sent.id, url: sent.url, publishedAt: new Date(), uploadRef: null })
    .where(eq(posts.id, post.id));
  await cleanUp();
}

const saveRef = (postId: string, uploadRef: string | null) => db().update(posts).set({ uploadRef }).where(eq(posts.id, postId));

const videoOf = async (post: Post) =>
  (await db().select({ key: renders.videoKey, bytes: renders.fileBytes }).from(renders).where(eq(renders.id, post.renderId)))[0];

/** The video an earlier try published after all, or null when it is certain there is none. Throws when nobody knows. */
async function earlierUpload(post: Post, platform: Publisher): Promise<Published | null> {
  if (!post.uploadRef) return null;
  const state = await platform.check(post.uploadRef, (await videoOf(post)).bytes ?? 0);
  if (state === "unfinished") return null;
  if (state === "processing") throw new Error("The platform has the video but has not confirmed it yet. Post it again in a few minutes: that checks first.");
  if (state === "unknown") {
    await saveRef(post.id, null);
    throw new Error("The platform cannot say whether an earlier try worked. Check the channel, and post it again only if it is not there.");
  }
  return state;
}

async function upload(post: Post, platform: Publisher): Promise<Published> {
  const { key } = await videoOf(post);
  if (!key) throw new Error("This video is no longer stored. Render it again to post it.");
  const video = await readVideo(key);
  const { title, description, privacy } = post;
  const ref = await platform.start({ title, description: description ?? "", privacy: privacy ?? "private", bytes: video.length });
  await saveRef(post.id, ref);
  try {
    return await platform.send(ref, video);
  } catch (err) {
    // Sometimes only the answer got lost, not the video.
    const state = await platform.check(ref, video.length).catch(() => null);
    if (state && typeof state === "object") return state;
    throw err;
  }
}

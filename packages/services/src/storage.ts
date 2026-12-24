import { and, eq, exists, isNotNull, isNull, lt, ne, notExists, or, sql, sum } from "drizzle-orm";
import { db, loadEnv, posts, renders, storageUsage, type Db } from "@reels/db";
import { Storage, type UploadLink } from "@reels/storage";

/**
 * R2 has no spending cap, so these are ours. They are far inside its free tier (10 GB, a million writes and ten
 * million reads a month), as months here are not quite Cloudflare's and a link can be used more than once.
 */
export const STORAGE_LIMITS = { bytes: 2e9, writes: 10_000, reads: 100_000 };

/** How often one upload may be tried. All of them are counted when the link is made. */
const UPLOAD_TRIES = 3;
/** Browsers read a video in several pieces, so one link to watch it counts as this many reads. */
const READS_PER_VIEW = 20;
/** A day before Cloudflare's own rule deletes the file, so that this database never points at nothing. */
const KEEP_DAYS = 13;
/** No render starts with less room than this left. The largest video so far is 24 MB. */
const ROOM_FOR_ONE = 50e6;

const MINUTE = 60;
type Tx = Pick<Db, "select" | "insert" | "update">;

let instance: Storage | undefined;

/** The bucket videos wait in. Throws when it is not set up. */
export function storage(): Storage {
  if (instance) return instance;
  loadEnv();
  const { R2_ACCOUNT_ID: account, R2_BUCKET: bucket, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!account || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Video storage is not set up. Set the four R2_ values in .env, and in Vercel for the hosted dashboard (see README).");
  }
  const endpoint = process.env.R2_ENDPOINT || `https://${account}.r2.cloudflarestorage.com`;
  return (instance = new Storage({ endpoint, bucket, accessKeyId, secretAccessKey }));
}

// --- Limits

const thisMonth = () => new Date().toISOString().slice(0, 7);

/** Counts operations before they happen, and refuses the ones that would pass the monthly limit. */
async function spend(kind: "writes" | "reads", n: number, tx: Tx = db()): Promise<void> {
  const used = storageUsage[kind];
  const [row] = await tx
    .insert(storageUsage)
    .values({ month: thisMonth(), [kind]: n })
    .onConflictDoUpdate({
      target: storageUsage.month,
      set: { [kind]: sql`${used} + ${n}` },
      setWhere: sql`${used} + ${n} <= ${STORAGE_LIMITS[kind]}`,
    })
    .returning();
  if (!row) throw new Error(`This month's limit on storage ${kind} is reached, which keeps Cloudflare free. It resets on the 1st.`);
}

async function storedBytes(tx: Tx = db()): Promise<number> {
  const [row] = await tx.select({ total: sum(renders.fileBytes).mapWith(Number) }).from(renders).where(isNotNull(renders.videoKey));
  return row.total ?? 0;
}

const FULL = "Video storage is at its limit, which keeps Cloudflare free. Post or delete some finished videos, then retry.";

/** Throws when a new video would not fit, before anyone spends time rendering it. */
export async function checkRoom(): Promise<void> {
  if ((await storedBytes()) + ROOM_FOR_ONE > STORAGE_LIMITS.bytes) throw new Error(FULL);
}

export async function storageStatus() {
  const [bytes, [month]] = await Promise.all([
    storedBytes(),
    db().select().from(storageUsage).where(eq(storageUsage.month, thisMonth())),
  ]);
  return { bytes, writes: month?.writes ?? 0, reads: month?.reads ?? 0 };
}

// --- Videos

/** Reserves room for a render's video and returns where to send it. */
export async function uploadLink(renderId: string, bytes: number): Promise<UploadLink & { tries: number }> {
  const key = `renders/${renderId}.mp4`;
  await db().transaction(async (tx) => {
    // First, as it locks the month's row: two uploads can then never both take the last room.
    await spend("writes", UPLOAD_TRIES, tx);
    const [row] = await tx
      .update(renders)
      .set({ videoKey: key, fileBytes: bytes })
      .where(and(eq(renders.id, renderId), eq(renders.status, "rendering"), isNull(renders.deletedAt)))
      .returning({ id: renders.id });
    if (!row) throw new Error("This render was deleted or stopped.");
    if ((await storedBytes(tx)) > STORAGE_LIMITS.bytes) throw new Error(FULL);
  });
  return { ...(await storage().uploadLink(key, bytes, 30 * MINUTE)), tries: UPLOAD_TRIES };
}

/** A link that plays a video for an hour, or null when it is not stored. */
export async function watchLink(renderId: string): Promise<string | null> {
  const [row] = await db().select({ key: renders.videoKey }).from(renders).where(and(eq(renders.id, renderId), eq(renders.status, "done")));
  if (!row?.key) return null;
  await spend("reads", READS_PER_VIEW);
  return storage().viewLink(row.key, 60 * MINUTE);
}

export async function readVideo(key: string): Promise<Uint8Array<ArrayBuffer>> {
  await spend("reads", 1);
  return storage().download(key);
}

/**
 * Deletes every video that is no longer needed (posted, failed, deleted in the dashboard, or old), then the rows of
 * deleted renders. A video that cannot be deleted now stays on record, and the next call tries again.
 */
export async function cleanUp(): Promise<void> {
  const itsPosts = (where: ReturnType<typeof or>) => db().select().from(posts).where(and(eq(posts.renderId, renders.id), where));
  const old = new Date(Date.now() - KEEP_DAYS * 24 * 60 * MINUTE * 1000);
  const unneeded = await db()
    .select({ id: renders.id, key: renders.videoKey })
    .from(renders)
    .where(
      and(
        isNotNull(renders.videoKey),
        ne(renders.status, "rendering"),
        notExists(itsPosts(or(eq(posts.status, "queued"), eq(posts.status, "uploading")))),
        or(isNotNull(renders.deletedAt), eq(renders.status, "failed"), lt(renders.completedAt, old), exists(itsPosts(eq(posts.status, "published")))),
      ),
    );
  for (const { id, key } of unneeded) {
    try {
      await storage().remove(key!);
      await db().update(renders).set({ videoKey: null }).where(eq(renders.id, id));
    } catch (err) {
      console.error("[clean up]", err);
    }
  }
  // Published posts keep their render's row, so their views stay in the analytics.
  await db()
    .delete(renders)
    .where(and(isNotNull(renders.deletedAt), ne(renders.status, "rendering"), isNull(renders.videoKey), notExists(itsPosts(undefined))));
}

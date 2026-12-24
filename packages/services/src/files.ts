import { existsSync, rmSync } from "node:fs";
import { and, eq, isNotNull, notExists } from "drizzle-orm";
import { db, posts, renders, type Render } from "@reels/db";

/**
 * Finishes deleting a render: its files, then its row unless a post still needs it. Returns false
 * when that has to wait, because it is still rendering or its files are on another machine.
 * `ownsFiles` is set by the worker, for which a missing file means it is already gone.
 */
export async function purgeRender(row: Pick<Render, "id" | "status" | "filePath">, ownsFiles = false): Promise<boolean> {
  if (row.status === "rendering") return false;
  if (row.filePath) {
    if (!ownsFiles && !existsSync(row.filePath)) return false;
    rmSync(row.filePath, { force: true });
    rmSync(row.filePath.replace(/\.mp4$/, ".json"), { force: true });
    await db().update(renders).set({ filePath: null, fileBytes: null }).where(eq(renders.id, row.id));
  }
  const anyPost = db().select().from(posts).where(eq(posts.renderId, renders.id));
  await db().delete(renders).where(and(eq(renders.id, row.id), notExists(anyPost)));
  return true;
}

/** Worker only: finishes every deletion that was waiting for this machine. */
export async function purgeDeleted(): Promise<void> {
  const rows = await db().select().from(renders).where(isNotNull(renders.deletedAt));
  for (const row of rows) {
    // Published renders stay as rows; there is nothing left to do once their file is gone.
    if (row.filePath || row.status !== "done") await purgeRender(row, true).catch((err) => console.error("[cleanup]", err));
  }
}

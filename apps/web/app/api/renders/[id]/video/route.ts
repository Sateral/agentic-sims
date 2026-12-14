import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db, renders } from "@reels/db";

/** Streams a finished render, with Range support so the player can seek. */
export async function GET(req: Request, ctx: RouteContext<"/api/renders/[id]/video">) {
  const { id } = await ctx.params;
  const [row] = await db().select({ filePath: renders.filePath }).from(renders).where(eq(renders.id, id));
  if (!row?.filePath) return new Response("Not found", { status: 404 });

  let size: number;
  try {
    size = (await stat(row.filePath)).size;
  } catch {
    return new Response("Video file is missing on disk", { status: 404 });
  }

  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  const start = range?.[1] ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }

  const body = Readable.toWeb(createReadStream(row.filePath, { start, end })) as ReadableStream;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
      ...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
    },
  });
}

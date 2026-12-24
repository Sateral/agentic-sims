import { watchLink } from "@reels/services";

/** Sends the player to the video in storage. The browser remembers where for almost as long as the link works. */
export async function GET(_req: Request, ctx: RouteContext<"/api/renders/[id]/video">) {
  const { id } = await ctx.params;
  const link = await watchLink(id);
  if (!link) return new Response("This video is no longer stored", { status: 404 });
  return new Response(null, { status: 307, headers: { location: link, "cache-control": "private, max-age=3000" } });
}

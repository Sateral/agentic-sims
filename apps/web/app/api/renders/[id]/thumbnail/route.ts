import { getThumbnail } from "@reels/services";

export async function GET(_req: Request, ctx: RouteContext<"/api/renders/[id]/thumbnail">) {
  const { id } = await ctx.params;
  const image = await getThumbnail(id);
  if (!image) return new Response("Not found", { status: 404 });
  // A finished render never changes.
  return new Response(new Uint8Array(image), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
}

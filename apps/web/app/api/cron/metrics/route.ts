import { collectMetrics } from "@reels/platforms";

/** Called hourly by Vercel (see vercel.json), which sends CRON_SECRET along. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  return Response.json({ measured: await collectMetrics() });
}

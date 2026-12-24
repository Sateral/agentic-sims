import { hourlyUpkeep } from "@reels/services";

export const maxDuration = 300;

/** Called hourly by Vercel (see vercel.json), which sends CRON_SECRET along. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const result = await hourlyUpkeep();
  return Response.json(result, { status: result.ok ? 200 : 500 });
}

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { youtubeConnectUrl } from "@reels/services";

/** Starts the Google consent flow. A one-time state cookie guards the callback against forged requests. */
export async function GET(req: Request) {
  const state = randomUUID();
  (await cookies()).set("yt_oauth_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  redirect(youtubeConnectUrl(state, new URL(req.url).origin));
}

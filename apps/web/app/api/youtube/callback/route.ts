import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { finishYouTubeConnect } from "@reels/services";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const jar = await cookies();
  const expected = jar.get("yt_oauth_state")?.value;
  jar.delete("yt_oauth_state");

  let message: string;
  if (params.get("error")) message = `Google: ${params.get("error")}`;
  else if (!expected || params.get("state") !== expected) message = "The sign-in link expired. Try connecting again.";
  else {
    try {
      const { channel } = await finishYouTubeConnect(params.get("code") ?? "", new URL(req.url).origin);
      message = `Connected ${channel}`;
    } catch (err) {
      message = err instanceof Error ? err.message : "Could not connect YouTube";
    }
  }
  redirect(`/settings?youtube=${encodeURIComponent(message)}`);
}

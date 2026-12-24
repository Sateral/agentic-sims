import { eq } from "drizzle-orm";
import { accounts, db, loadEnv, type Account } from "@reels/db";
import { connectYouTube, youtubeAuthUrl, youtubePublisher, type Publisher, type YouTubeApp, type YouTubeLogin } from "@reels/platforms";

const YOUTUBE_REDIRECT_PATH = "/api/youtube/callback";

function youtubeApp(): YouTubeApp | null {
  loadEnv();
  const { YOUTUBE_CLIENT_ID: clientId, YOUTUBE_CLIENT_SECRET: clientSecret } = process.env;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function requireYouTubeApp(): YouTubeApp {
  const app = youtubeApp();
  if (!app) throw new Error("Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env, or in Vercel for the hosted dashboard (see README).");
  return app;
}

export const youtubeConfigured = (): boolean => youtubeApp() !== null;

export async function getAccount(platform: Account["platform"]): Promise<Pick<Account, "name" | "connectedAt"> | null> {
  const [row] = await db().select({ name: accounts.name, connectedAt: accounts.connectedAt }).from(accounts).where(eq(accounts.platform, platform));
  return row ?? null;
}

/**
 * Google's consent page. `origin` is where the dashboard is being used (http://localhost:3000 or the
 * hosted URL), so the flow returns to the same place. Each one must be an authorized redirect URI in Google Cloud.
 */
export function youtubeConnectUrl(state: string, origin: string): string {
  return youtubeAuthUrl(requireYouTubeApp(), origin + YOUTUBE_REDIRECT_PATH, state);
}

/** Exchanges the code Google sent back for a login, and stores the channel as the connected account. */
export async function finishYouTubeConnect(code: string, origin: string): Promise<{ channel: string }> {
  const channel = await connectYouTube(requireYouTubeApp(), origin + YOUTUBE_REDIRECT_PATH, code);
  const row = { platform: "youtube" as const, ...channel, connectedAt: new Date() };
  await db().insert(accounts).values(row).onConflictDoUpdate({ target: accounts.platform, set: row });
  return { channel: row.name };
}

/** The connected channel's login, or null when none is connected. */
export async function youtubeLogin(): Promise<YouTubeLogin | null> {
  const [account] = await db().select({ refreshToken: accounts.refreshToken }).from(accounts).where(eq(accounts.platform, "youtube"));
  return account ? { ...requireYouTubeApp(), refreshToken: account.refreshToken } : null;
}

/** The connected account on a platform, ready to upload to. */
export async function publisherFor(platform: Account["platform"]): Promise<Publisher> {
  if (platform !== "youtube") throw new Error(`Publishing to ${platform} is not built yet`);
  const login = await youtubeLogin();
  if (!login) throw new Error("YouTube is not connected. Connect it on the Settings page.");
  return youtubePublisher(login);
}

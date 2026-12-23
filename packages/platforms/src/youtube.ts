import { createReadStream } from "node:fs";
import { auth, youtube } from "@googleapis/youtube";
import { youtubeAnalytics } from "@googleapis/youtubeanalytics";
import { eq } from "drizzle-orm";
import { accounts, db, loadEnv } from "@reels/db";

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

export const YOUTUBE_REDIRECT_PATH = "/api/youtube/callback";

/**
 * `origin` is where the dashboard is being used (http://localhost:3000 or the hosted URL), so the
 * consent flow returns to the same place. Each origin must be an authorized redirect URI in Google Cloud.
 */
function oauthClient(origin = process.env.APP_URL || "http://localhost:3000") {
  loadEnv();
  const { YOUTUBE_CLIENT_ID: id, YOUTUBE_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) throw new Error("Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env, or in Vercel for the hosted dashboard (see README).");
  return new auth.OAuth2(id, secret, `${origin}${YOUTUBE_REDIRECT_PATH}`);
}

export function youtubeConfigured(): boolean {
  loadEnv();
  return Boolean(process.env.YOUTUBE_CLIENT_ID && process.env.YOUTUBE_CLIENT_SECRET);
}

/** Google consent page. `prompt: consent` makes Google return a refresh token every time. */
export function youtubeAuthUrl(state: string, origin?: string): string {
  return oauthClient(origin).generateAuthUrl({ access_type: "offline", prompt: "consent", scope: SCOPES, state });
}

/** Exchanges the callback code for tokens and stores the channel as the connected account. */
export async function connectYouTube(code: string, origin?: string): Promise<{ channel: string }> {
  const client = oauthClient(origin);
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error("Google returned no refresh token; try connecting again.");
  client.setCredentials(tokens);
  const res = await youtube({ version: "v3", auth: client }).channels.list({ part: ["snippet"], mine: true });
  const channel = res.data.items?.[0];
  if (!channel?.id) throw new Error("This Google account has no YouTube channel.");
  const row = {
    platform: "youtube" as const,
    externalId: channel.id,
    name: channel.snippet?.title ?? channel.id,
    refreshToken: tokens.refresh_token,
    scopes: tokens.scope ?? SCOPES.join(" "),
    connectedAt: new Date(),
  };
  await db().insert(accounts).values(row).onConflictDoUpdate({ target: accounts.platform, set: row });
  return { channel: row.name };
}

/** OAuth client for the connected channel; access tokens refresh automatically. */
async function channelAuth() {
  const [account] = await db().select().from(accounts).where(eq(accounts.platform, "youtube"));
  if (!account) throw new Error("YouTube is not connected. Connect it on the Settings page.");
  const client = oauthClient();
  client.setCredentials({ refresh_token: account.refreshToken });
  try {
    await client.getAccessToken();
  } catch (err) {
    if (!String(err).includes("invalid_grant")) throw err;
    // Google drops the permission after 7 days while the OAuth app is in testing, or when it is revoked.
    throw new Error("YouTube access has expired. Reconnect YouTube on the Settings page.");
  }
  return client;
}

export async function youtubeClient() {
  return youtube({ version: "v3", auth: await channelAuth() });
}

export type Privacy = "private" | "unlisted" | "public";

/**
 * Uploads a vertical video. YouTube files any vertical video up to 3 minutes as a Short;
 * #Shorts in the title is optional. Videos from an unaudited API project are locked to private.
 */
export async function uploadToYouTube(opts: {
  filePath: string;
  title: string;
  description?: string;
  tags?: string[];
  privacy: Privacy;
}): Promise<{ id: string; url: string }> {
  const yt = await youtubeClient();
  const res = await yt.videos.insert({
    part: ["snippet", "status"],
    notifySubscribers: true,
    requestBody: {
      snippet: {
        title: opts.title.slice(0, 100),
        description: opts.description ?? "",
        tags: opts.tags,
        categoryId: "28", // Science & Technology
      },
      status: { privacyStatus: opts.privacy, selfDeclaredMadeForKids: false },
    },
    media: { mimeType: "video/mp4", body: createReadStream(opts.filePath) },
  });
  const id = res.data.id;
  if (!id) throw new Error("YouTube accepted the upload but returned no video id");
  return { id, url: `https://www.youtube.com/shorts/${id}` };
}

export interface VideoMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  avgViewSeconds: number | null;
  avgViewPercent: number | null;
}

const chunk = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));

/**
 * Current counts for each video. Views, likes and comments come from the Data API (live, 1 quota
 * unit per 50 videos). Shares and retention come from the Analytics API, which lags by a day or two,
 * so they stay null until YouTube has them.
 */
export async function youtubeMetrics(videoIds: string[], since: Date): Promise<Map<string, VideoMetrics>> {
  const authClient = await channelAuth();
  const yt = youtube({ version: "v3", auth: authClient });
  const result = new Map<string, VideoMetrics>();

  for (const ids of chunk(videoIds, 50)) {
    const res = await yt.videos.list({ part: ["statistics"], id: ids, maxResults: 50 });
    for (const v of res.data.items ?? []) {
      if (!v.id) continue;
      const n = (x?: string | null) => Number(x ?? 0);
      result.set(v.id, {
        views: n(v.statistics?.viewCount),
        likes: n(v.statistics?.likeCount),
        comments: n(v.statistics?.commentCount),
        shares: 0,
        avgViewSeconds: null,
        avgViewPercent: null,
      });
    }
  }

  const analytics = youtubeAnalytics({ version: "v2", auth: authClient });
  const day = (d: Date) => d.toISOString().slice(0, 10);
  for (const ids of chunk([...result.keys()], 200)) {
    const res = await analytics.reports.query({
      ids: "channel==MINE",
      startDate: day(since),
      endDate: day(new Date()),
      dimensions: "video",
      filters: `video==${ids.join(",")}`,
      metrics: "shares,averageViewDuration,averageViewPercentage",
      maxResults: 200,
      sort: "-shares",
    });
    for (const [id, shares, seconds, percent] of (res.data.rows ?? []) as [string, number, number, number][]) {
      const m = result.get(id);
      if (m) Object.assign(m, { shares, avgViewSeconds: seconds, avgViewPercent: percent });
    }
  }
  return result;
}

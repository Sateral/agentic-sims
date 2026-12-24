import { createReadStream } from "node:fs";
import { auth, youtube } from "@googleapis/youtube";
import { youtubeAnalytics } from "@googleapis/youtubeanalytics";

/** The Google Cloud OAuth client. */
export interface YouTubeApp {
  clientId: string;
  clientSecret: string;
}

/** Permission to act for one channel. */
export interface YouTubeLogin extends YouTubeApp {
  refreshToken: string;
}

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

/** Google consent page. `prompt: consent` makes Google return a refresh token every time. */
export function youtubeAuthUrl(app: YouTubeApp, redirectUri: string, state: string): string {
  return new auth.OAuth2(app.clientId, app.clientSecret, redirectUri).generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
  });
}

/** Exchanges the callback code for a login and looks up which channel it is for. */
export async function connectYouTube(
  app: YouTubeApp,
  redirectUri: string,
  code: string,
): Promise<{ externalId: string; name: string; refreshToken: string; scopes: string }> {
  const client = new auth.OAuth2(app.clientId, app.clientSecret, redirectUri);
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error("Google returned no refresh token; try connecting again.");
  client.setCredentials(tokens);
  const res = await youtube({ version: "v3", auth: client }).channels.list({ part: ["snippet"], mine: true });
  const channel = res.data.items?.[0];
  if (!channel?.id) throw new Error("This Google account has no YouTube channel.");
  return {
    externalId: channel.id,
    name: channel.snippet?.title ?? channel.id,
    refreshToken: tokens.refresh_token,
    scopes: tokens.scope ?? SCOPES.join(" "),
  };
}

/** OAuth client for one channel; access tokens refresh automatically. */
async function channelAuth(login: YouTubeLogin) {
  const client = new auth.OAuth2(login.clientId, login.clientSecret);
  client.setCredentials({ refresh_token: login.refreshToken });
  try {
    await client.getAccessToken();
  } catch (err) {
    if (!String(err).includes("invalid_grant")) throw err;
    // Google drops the permission after 7 days while the OAuth app is in testing, or when it is revoked.
    throw new Error("YouTube access has expired. Reconnect YouTube on the Settings page.");
  }
  return client;
}

export interface Upload {
  filePath: string;
  title: string;
  description?: string;
  tags?: string[];
  privacy: "private" | "unlisted" | "public";
}

/**
 * Uploads a vertical video. YouTube files any vertical video up to 3 minutes as a Short;
 * #Shorts in the title is optional.
 */
export async function uploadToYouTube(login: YouTubeLogin, opts: Upload): Promise<{ id: string; url: string }> {
  const yt = youtube({ version: "v3", auth: await channelAuth(login) });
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
export async function youtubeMetrics(login: YouTubeLogin, videoIds: string[], since: Date): Promise<Map<string, VideoMetrics>> {
  const authClient = await channelAuth(login);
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

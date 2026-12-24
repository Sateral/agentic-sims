import { auth, youtube } from "@googleapis/youtube";
import { youtubeAnalytics } from "@googleapis/youtubeanalytics";
import type { Published, Publisher } from "./publisher";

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

const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";

export async function youtubePublisher(login: YouTubeLogin): Promise<Publisher> {
  const { token } = await (await channelAuth(login)).getAccessToken();
  return resumableUploads(token!);
}

/**
 * YouTube's resumable upload protocol, whose session link can be asked later what became of the upload:
 * https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
 */
export function resumableUploads(token: string): Publisher {
  const request = (method: string, url: string, timeout: number, headers: Record<string, string>, body?: BodyInit) =>
    fetch(url, {
      method,
      body,
      headers: { authorization: `Bearer ${token}`, ...headers },
      redirect: "manual", // YouTube uses status 308 for something else
      signal: AbortSignal.timeout(timeout),
    });

  return {
    async start({ title, description, privacy, bytes }) {
      const res = await request(
        "POST",
        UPLOAD_URL,
        30_000,
        { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": "video/mp4", "x-upload-content-length": String(bytes) },
        JSON.stringify({
          snippet: { title: title.slice(0, 100), description, categoryId: "28" }, // Science & Technology
          status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
        }),
      );
      const session = res.headers.get("location");
      if (!res.ok || !session) throw await refusal(res);
      return session;
    },

    async send(session, video) {
      const res = await request("PUT", session, 140_000, { "content-type": "video/mp4" }, video);
      if (!res.ok) throw await refusal(res);
      return published(res);
    },

    async check(session, bytes) {
      const res = await request("PUT", session, 30_000, { "content-range": `bytes */${bytes}` });
      if (res.ok) return published(res);
      if (res.status === 308) return res.headers.get("range") === `bytes=0-${bytes - 1}` ? "processing" : "unfinished";
      if (res.status === 404 || res.status === 410) return "unknown";
      if (res.status === 400) return "unfinished"; // YouTube refused the video itself
      throw await refusal(res);
    },
  };
}

/** YouTube files any vertical video up to 3 minutes as a Short; #Shorts in the title is optional. */
async function published(res: Response): Promise<Published> {
  const { id } = (await res.json()) as { id?: string };
  if (!id) throw new Error("YouTube accepted the upload but returned no video id");
  return { id, url: `https://www.youtube.com/shorts/${id}` };
}

async function refusal(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return new Error(`YouTube refused the upload: ${body?.error?.message ?? `HTTP ${res.status}`}`);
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

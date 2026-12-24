import { connection } from "next/server";
import { Camera, Music } from "lucide-react";
import { YouTubeIcon } from "@/components/youtube-icon";
import { getAccount, STORAGE_LIMITS, storageStatus, youtubeConfigured } from "@reels/services";
import { PageHeader } from "@/components/page-header";
import { ProgressBar } from "@/components/progress-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ago, bytes } from "@/lib/format";

export default async function SettingsPage(props: PageProps<"/settings">) {
  await connection();
  const notice = (await props.searchParams).youtube;
  const [youtube, storage] = await Promise.all([getAccount("youtube"), storageStatus()]);
  const configured = youtubeConfigured();

  const usage: [string, string, string, number][] = [
    ["Stored now", bytes(storage.bytes), bytes(STORAGE_LIMITS.bytes), storage.bytes / STORAGE_LIMITS.bytes],
    ["Writes this month", storage.writes.toLocaleString("en"), STORAGE_LIMITS.writes.toLocaleString("en"), storage.writes / STORAGE_LIMITS.writes],
    ["Reads this month", storage.reads.toLocaleString("en"), STORAGE_LIMITS.reads.toLocaleString("en"), storage.reads / STORAGE_LIMITS.reads],
  ];

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="The channels videos are posted to, and where they are stored until then." />
      {typeof notice === "string" && (
        <Card className="mb-6 py-3">
          <CardContent className="text-sm">{notice}</CardContent>
        </Card>
      )}

      <div className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-start gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <YouTubeIcon className="size-5" />
            </span>
            <div className="flex-1 space-y-1.5">
              <CardTitle className="flex items-center gap-2">
                YouTube
                {youtube && (
                  <Badge variant="outline" className="gap-1.5 rounded-full font-normal">
                    <span className="size-1.5 rounded-full bg-success" /> Connected
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                {youtube ? `${youtube.name} · connected ${ago(youtube.connectedAt)}` : "Uploads Shorts and reads their views and retention."}
              </CardDescription>
            </div>
            {configured && (
              <Button asChild variant={youtube ? "outline" : "default"}>
                <a href="/api/youtube/connect">{youtube ? "Reconnect" : "Connect"}</a>
              </Button>
            )}
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {configured ? (
              "Until Google audits the API project, every upload is forced to private."
            ) : (
              <>
                Add <code className="text-foreground">YOUTUBE_CLIENT_ID</code> and <code className="text-foreground">YOUTUBE_CLIENT_SECRET</code> to{" "}
                <code className="text-foreground">.env</code>, then restart the dashboard.
              </>
            )}
          </CardContent>
        </Card>

        {[
          { name: "TikTok", icon: Music },
          { name: "Instagram Reels", icon: Camera },
        ].map(({ name, icon: Icon }) => (
          <Card key={name} className="opacity-70">
            <CardHeader className="flex flex-row items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Icon className="size-5 text-muted-foreground" />
              </span>
              <div className="flex-1 space-y-1.5">
                <CardTitle>{name}</CardTitle>
                <CardDescription>Not built yet. It needs its own app approval first.</CardDescription>
              </div>
              <Badge variant="secondary">Coming later</Badge>
            </CardHeader>
          </Card>
        ))}

        <Card>
          <CardHeader>
            <CardTitle>Video storage</CardTitle>
            <CardDescription>
              Finished videos wait in Cloudflare R2 until they are posted. These limits are far below what Cloudflare gives for free, and uploads
              stop when one is reached.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 sm:grid-cols-3">
            {usage.map(([label, used, limit, share]) => (
              <div key={label} className="space-y-2">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-sm tabular-nums">
                  <span className="font-medium">{used}</span> <span className="text-muted-foreground">of {limit}</span>
                </div>
                <ProgressBar value={share} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { Camera, Music } from "lucide-react";
import { YouTubeIcon } from "@/components/youtube-icon";
import { accounts, db } from "@reels/db";
import { youtubeConfigured } from "@reels/platforms";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ago } from "@/lib/format";

export default async function SettingsPage(props: PageProps<"/settings">) {
  await connection();
  const notice = (await props.searchParams).youtube;
  const [youtube] = await db().select().from(accounts).where(eq(accounts.platform, "youtube"));
  const configured = youtubeConfigured();

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Connect the channels videos are posted to." />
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
      </div>
    </div>
  );
}

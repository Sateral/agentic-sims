import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { accounts, db } from "@reels/db";
import { youtubeConfigured } from "@reels/platforms";
import { ago } from "@/lib/format";

export default async function SettingsPage(props: PageProps<"/settings">) {
  await connection();
  const notice = (await props.searchParams).youtube;
  const [youtube] = await db().select().from(accounts).where(eq(accounts.platform, "youtube"));
  const configured = youtubeConfigured();

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold">Settings</h1>
      {typeof notice === "string" && <p className="rounded-lg border border-line bg-panel px-4 py-3 text-sm">{notice}</p>}

      <section className="space-y-3 rounded-xl border border-line bg-panel p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">YouTube</h2>
          {youtube && <span className="text-sm text-emerald-300">Connected</span>}
        </div>
        {!configured ? (
          <p className="text-sm text-muted">
            Add <code>YOUTUBE_CLIENT_ID</code> and <code>YOUTUBE_CLIENT_SECRET</code> to <code>.env</code>, then restart the dashboard.
          </p>
        ) : (
          <>
            {youtube && (
              <p className="text-sm text-muted">
                {youtube.name} · connected {ago(youtube.connectedAt)}
              </p>
            )}
            <a href="/api/youtube/connect" className="inline-block rounded-md bg-accent px-4 py-2 text-sm font-medium text-bg">
              {youtube ? "Reconnect" : "Connect YouTube"}
            </a>
          </>
        )}
        <p className="text-xs text-muted">
          Uploads from an API project that hasn&apos;t passed Google&apos;s audit are locked to private until the audit clears.
        </p>
      </section>

      <section className="space-y-1 rounded-xl border border-line bg-panel p-5">
        <h2 className="font-medium">TikTok and Instagram</h2>
        <p className="text-sm text-muted">Not built yet. They need their own app approvals first.</p>
      </section>
    </div>
  );
}

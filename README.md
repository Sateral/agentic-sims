# Simulation Reels

Generates short, satisfying simulation videos (ring escapes, battle balls, algorithm races) as finished
1080x1920 MP4s with synced sound, ready for YouTube Shorts, TikTok and Instagram Reels.

## How it works

```
simulations/<id>/       one folder per simulation (logic + drawing + sound rules)
packages/core           plugin contract, seeded RNG, fixed-timestep runner
packages/casting        picks a random seed, skipping bad lengths and really dull runs
packages/player         draws a simulation: live with sound, or frame by frame for the renderer
packages/audio          procedural synth + mixer: simulation events -> WAV
packages/renderer       CLI: headless Chromium -> raw frames -> ffmpeg H.264 + AAC
packages/review         CLI: turns a video into pictures and measurements that Claude can judge
packages/db             Drizzle schema (Postgres schema "reels"): renders, posts, metric snapshots
packages/platforms      YouTube uploads and view counts
packages/storage        the Cloudflare R2 bucket where videos wait until they are posted
packages/services       every rule: renders, posts, accounts, metrics, handing out jobs
packages/tunes          melodies and backing music that simulations share
packages/drawing        colours, text, light, sparks and confetti that views share
packages/worker         runs on your PC: renders queued videos and stores them
apps/web                Next.js dashboard: start renders, watch progress, play videos
```

1. A simulation is a pure, seeded state machine. The same seed always produces the same video.
2. The player draws it with PixiJS (WebGL). In the dashboard it plays live; for rendering, headless Chromium
   steps it one frame at a time and streams raw pixels to ffmpeg, so frames are never dropped.
3. Every bounce, escape or hit is an event. Events become sound in an offline mix, so audio lines up with
   the picture to the sample.

## Setup (Windows, macOS or Linux)

Needs Node.js 22 or newer.

```bash
npm install
npx playwright install chromium   # the browser used for headless rendering
```

ffmpeg comes from the `ffmpeg-static` package. To use your own build, set `FFMPEG_PATH`.

## Use it

```bash
npm run preview                                # live preview at http://localhost:5173
npm run sims                                   # list simulations
npm run scan -- ring-escape                    # which seeds end in time, most dramatic first
npm run render -- ring-escape --seed auto      # pick a good seed and render it
npm run render -- ring-escape --seed 49 --param rings=20 --param balls=2
npm run render -- maze-race --seed auto --param first=bfs --param second=dfs --param shape=heart
npm run render -- marble-round --seed auto --param tune=frere
npm run render -- marble-knockout --seed auto --param tune=canon
npm run render -- territory-battle --seed auto --param fighters=3
npm run review -- maze-race --seed auto         # quick draft, laid out so Claude can judge it
npm run review -- a.mp4 b.mp4                  # the same for finished videos, side by side
npm test                                       # determinism checks for every simulation
```

Videos land in `out/<sim>/<sim>-seed<N>.mp4`, with a `.json` next to each one recording the seed, parameters,
hook text and event counts, so any video can be reproduced exactly.

On Windows, Chromium draws through Direct3D, so a discrete GPU does the rendering. To also encode on the GPU,
pass `--encoder amf` (AMD) or `--encoder nvenc` (NVIDIA); this needs an ffmpeg build with that encoder, such as
the gyan.dev full build, set via `FFMPEG_PATH`.

The render log prints which graphics device Chromium is using. With a real GPU a 60 s video renders in a few
minutes; on a machine without one (SwiftShader) it runs at about 2 frames per second.

## Worker

The worker runs on the PC that renders. It needs two lines in `.env`, and no database, storage or YouTube keys:

```bash
DASHBOARD_URL="https://<your-app>.vercel.app"  # or http://localhost:3000
WORKER_KEY="..."                               # the same random text (16+ characters) as on the dashboard
```

```bash
npm run worker                                 # leave running: renders what is queued, one at a time
```

The dashboard works without the worker: you can browse, watch, play a simulation before rendering it, post, delete, check views and queue new renders.
The worker only renders, and catches up on what was queued while it was off. The sidebar shows whether it is on.
Ctrl+C puts an unfinished render back in the queue; after a crash it becomes available again within 2 minutes.
A queued render fixes its settings, caption and code version. If the worker has other simulation code than the
dashboard, the render waits and the sidebar says **Worker needs an update**: run `git pull` and `npm install` on that PC
and start it again.

## Running the dashboard yourself

Only needed to work on the dashboard; otherwise use the [hosted one](#hosting-the-dashboard-on-vercel). Copy
`.env.example` to `.env` and fill in the Neon connection strings (the direct one is only for migrations), the
[video storage](#video-storage) values and `WORKER_KEY`. Then:

```bash
npm run db:migrate                             # create or update the tables (safe to re-run)
npm run db:studio                              # browse the tables
npm run dashboard                              # http://localhost:3000
```

Schema changes: edit `packages/db/src/schema.ts`, run `npm run db:generate`, commit the new file in
`packages/db/drizzle/`, then `npm run db:migrate`. The v2 tables live in the `reels` Postgres schema, so the
legacy Prisma tables in `public` are left alone.

## Video storage

Finished videos wait in a private [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket until they are posted, and
are deleted after that (or after 13 days). One-time setup:

1. Create a bucket with the Standard storage class and public access off. Add a lifecycle rule that deletes objects
   after 14 days, in case our own cleanup ever fails.
2. Create an **Account API token** with **Object Read & Write** on that one bucket.
3. Set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in Vercel, and in `.env` if you
   run the dashboard yourself.

R2 is free up to 10 GB, a million writes and ten million reads a month, and has no spending cap. The app therefore stops
at 2 GB, 10,000 writes and 100,000 reads; **Settings** shows how much is used.

To try things without a real bucket, set `R2_ENDPOINT` to
[Cloudflare's local one](https://developers.cloudflare.com/r2/local-development/).

## Posting to YouTube

One-time setup in [Google Cloud Console](https://console.cloud.google.com/):

1. Create a project and enable **YouTube Data API v3** and **YouTube Analytics API**.
2. Configure the OAuth consent screen as **External**, and add your Google account as a test user.
3. Create an OAuth client of type **Web application** with the redirect URI
   `http://localhost:3000/api/youtube/callback`.
4. Put its ID and secret in `.env` as `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET`, then restart the dashboard.

Then open **Settings → Connect YouTube** and pick your channel. A finished render shows a **Post to YouTube**
form, and the post's link appears on the render page. This does not need your PC. Until Google audits the API
project, every upload is forced to private, whatever privacy you pick.

## Hosting the dashboard on Vercel

The dashboard runs on Vercel while the worker keeps rendering on your PC. The worker asks the dashboard for work, so
renders queued there are picked up by `npm run worker`.

1. In Vercel, **Add New → Project**, import this repository, set **Root Directory** to `apps/web`
   (framework Next.js is detected; keep the default install and build commands).
2. Add these environment variables (Production): `DATABASE_URL`, the four `R2_` values, `WORKER_KEY` (the
   text your worker sends; 16+ characters), `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `DASHBOARD_PASSWORD` (anyone with the URL can
   otherwise queue renders and post to your channel) and `CRON_SECRET` (any random text of 16+
   characters; it protects the hourly call).
3. Deploy. In Google Cloud, add `https://<your-app>.vercel.app/api/youtube/callback` as another
   authorized redirect URI so Connect YouTube also works from the hosted dashboard.

Every push to `main` redeploys.

## Analytics

Every published post is measured on a schedule: hourly for its first 2 days, every 6 hours until day 7, then
daily until day 30. This does not need your PC: the hosted dashboard does it every hour (`apps/web/vercel.json`)
and whenever you open **Analytics**. Views, likes and comments are live; shares and the share of each video
watched come from YouTube Analytics, which lags by a day or two. **Analytics** charts them and filters by
publish date, simulation, platform and whether a clip was on top; **Refresh now** measures everything at once.

## Structure

[ARCHITECTURE.md](ARCHITECTURE.md) says what each part owns, the rules the code follows and what is still to move.
Every pull request is type-checked, tested and built (`.github/workflows/ci.yml`). The `packages/services` tests need a
Postgres server: set `TEST_DATABASE_URL` to a local one, or they are skipped. They make their own database and drop it.

## Adding a simulation

Create `simulations/<your-id>/index.ts` that default-exports `defineSimulation({...})`. It appears in the
preview, the CLI and the tests automatically; delete the folder to remove it. See
[docs/writing-a-simulation.md](docs/writing-a-simulation.md).

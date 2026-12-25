# Architecture

Simulation Reels makes short vertical videos from seeded simulations, posts them, and measures how they do.

This file holds the rules the code follows, and where it does not follow them yet. `npm test` enforces the import
rules (`packages/core/test/boundaries.test.ts`); change that test and this file together.

## Who owns what

| Part | Owns | Does not |
| --- | --- | --- |
| Dashboard (`apps/web`, on Vercel) and database (Neon) | Every decision: what to render, what to post, every state | Need a render machine to be running |
| Render machine (the worker, on a PC for now) | Turning a recipe into a video in storage, and keeping nothing | Post, schedule, delete or decide anything |

## Rules

1. **The render machine only renders.** Anything else that needs the PC to be on is a bug in the design.
2. **Business rules live in one place, `packages/services`.** Pages, schedules and the worker API stay thin and call
   it. Only services write to the database.
3. **One record, one state.** A row in `reels.renders` is both the record and the job. No second queue to disagree with.
4. **A video is a recipe:** simulation, seed, final parameters, caption and code version, fixed when it is queued.
   The same recipe always gives the same video.
5. **One adapter per platform**, each with the same actions (connect, publish, check status, read metrics) and no
   database access.
6. **Never post twice.** Save the platform's upload reference before sending the video; on a retry, ask the platform
   what happened before sending anything again.
7. **Simulations are independent folders.** One never imports another. Shared pieces go in a package.

## Modules

Imports only point down this list.

| Module | Job |
| --- | --- |
| `apps/web` | Pages, Server Actions, routes, schedules |
| `packages/worker` | Runs on the render machine: take a job, render it, report back. Imports only `core` and `renderer` |
| `packages/services` | Every rule and every query: renders, posts, accounts, metrics, analytics, handing out jobs |
| `packages/platforms` | YouTube today; Instagram and TikTok later. Gets logins as arguments |
| `packages/storage` | Links to a private R2 bucket, and deleting from it. Knows no limits: `services` counts first |
| `packages/db` | Schema, migrations and client |
| `packages/review` | A command for judging videos: pictures and measurements from an MP4. Nothing in the app uses it |
| `packages/renderer` | Recipe in, MP4 out: drives headless Chromium and ffmpeg |
| `packages/casting` | Chooses the seed of an automatic video: plays a random run without drawing it, and moves on to the next only when it has a bad length or is really dull. Not part of a video's code version, as it never changes how a chosen seed plays out |
| `packages/player` | Draws a simulation: frame by frame for the renderer, live with sound for the dashboard and `npm run preview` |
| `packages/audio` | Turns events into sound, with synthesized and recorded instruments (`NOTICES.md` has their licences). Runs in the browser too; only `@reels/audio/wav` needs Node |
| `simulations/*` | One folder per simulation, found automatically |
| `packages/tunes` | Melodies and backing music that simulations share |
| `packages/drawing` | What views share: colours, easing, text, lights, sparks, smoke, confetti. A view that needs something another one has moves it here |
| `packages/core` | The simulation contract, the fixed-step runner, seeded randomness, maths that is the same on every machine, the worker API's messages. Imports nothing of ours |

The dashboard also runs the simulations' logic, to check settings and predict how long a video will be.

## Live playback

A video does not have to be rendered to be watched. `createPlayback` (`packages/player/src/playback.ts`) runs the drawing
and sound code of the renderer in the visitor's browser, so what plays is what would be rendered. It needs no worker, no
storage and no server time, and its code is only downloaded when someone presses play. Used in two places:

- **Before rendering**, in the form. It starts over when a setting changes.
- **After the file is gone**, on the render's page. This plays the stored recipe with today's code, so the page says when the
  code has changed since, and compares when the simulation ends with when it ended in the video.

The sound of the whole run is made first and is the clock; the picture follows it.

## Code versions

`engineVersions` (`packages/core/src/version.ts`) hashes a simulation's folder together with the code all simulations
share, leaving out what only people read (`.md`). The dashboard fixes these hashes when it is built and stores one with every recipe. A worker sends its own hashes
when it asks for work and is only handed renders that match, so changing one simulation never affects renders of another.
A render that matches nothing stays queued and its page says why. Retrying keeps its recipe, for the dashboard's current code.

Code changes and old recipes stay, so a setting that did not exist yet gets the value that videos had before it
(`restoreRecipe` in `packages/core/src/recipe.ts`). Playing an old video, "Render again" and retrying all go through that, and
`replay.test.ts` holds real videos against it.

## Worker API

The worker knows two things: the dashboard's address and `WORKER_KEY`. It has no database or storage keys, and it always
calls out, so the PC needs no open port. The messages are defined once, in `packages/core/src/worker-api.ts`, and checked
on arrival. Every call is a `POST` to `/api/worker/<call>`:

| Call | What happens |
| --- | --- |
| `claim` | Hands out the oldest queued render whose code version matches, or nothing. Also how the dashboard knows the worker is on |
| `progress` | Every 5 seconds while rendering. Extends the lease; the answer says whether to keep going |
| `upload` | Checks the storage limits and answers with a link for a file of exactly that size |
| `done` | Records the finished video and its picture |
| `fail` | Records the error, or puts the render back in the queue when the worker was stopped with Ctrl+C |

A claim is a **lease** of 2 minutes with a new random id. If the worker crashes or the PC goes to sleep, the lease runs out
and the render can be claimed again, 3 times at most. Every later call must carry the current id, so a worker that comes
back late cannot overwrite the work of the next one. Two workers can never claim the same render
(`for update skip locked`).

## Life of a video

1. The worker claims it, renders it, asks for a link, uploads the file there and deletes its own copy.
2. It waits in Cloudflare R2. The dashboard plays it through a link that lasts an hour; lists show a small picture kept
   in the database, so opening a page never touches the bucket.
3. Posting runs on Vercel after the page has answered: start an upload with the platform, save its reference
   (`posts.upload_ref`), send the video. If that is cut off, or someone posts again after a failure, the platform is
   asked about the saved reference first. When it cannot say, a person decides; nothing is sent again on a guess.
4. Once posted, deleted, failed or 13 days old it leaves the bucket. The recipe and the picture stay, and
   "Render again" makes the same settings into a new render.

`hourlyUpkeep` finishes whatever was cut off. It is one hourly schedule rather than several, because every call wakes the
database and Neon's free hours are limited.

## Storage limits

Cloudflare R2 has no spending cap, so the cap is ours (`packages/services/src/storage.ts`), far inside the free tier:

- At most 2 GB stored, 10,000 writes and 100,000 reads a month, counted in our database before
  they happen. Past that, uploads and playback are refused. An upload link counts as 3 writes, a link to watch as 20 reads.
- Standard storage class only, a private bucket, short-lived links (an upload link fixes the exact size), and a key that works on that one bucket.
- At most 3 tries per operation. Nothing polls or lists the bucket when a page loads.
- Files go once posted, and a lifecycle rule in Cloudflare deletes everything after 14 days even if our code fails.

## Not there yet

Each step is one pull request into `main`.

| Step | Closes this gap |
| --- | --- |
| 6. Several accounts, scheduling, approval, Instagram | One account per platform |
| 7. Retention against the event timeline | |

## Left out on purpose

Cloud rendering (one PC renders far more than can be posted), customer accounts, tRPC, TanStack Query, Redis.
Add one when a real problem needs it, and write down which.

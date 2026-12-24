# Architecture

Simulation Reels makes short vertical videos from seeded simulations, posts them, and measures how they do.

This file holds the rules the code follows, and where it does not follow them yet. `npm test` enforces the import
rules (`packages/core/test/boundaries.test.ts`); change that test and this file together.

## Who owns what

| Part | Owns | Does not |
| --- | --- | --- |
| Dashboard (`apps/web`, on Vercel) and database (Neon) | Every decision: what to render, what to post, every state | Need a render machine to be running |
| Render machine (the worker, on a PC for now) | Turning a recipe into a video file | Post, schedule, delete or decide anything |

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
| `packages/worker` | Runs on the render machine: take a job, render it, report back |
| `packages/platforms` | YouTube today; Instagram and TikTok later |
| `packages/db` | Schema, migrations and client |
| `packages/review` | A command for judging videos: pictures and measurements from an MP4. Nothing in the app uses it |
| `packages/renderer` | Recipe in, MP4 out: drives headless Chromium and ffmpeg |
| `packages/player`, `packages/audio` | Drawing and sound; the player is the same page as the live preview |
| `simulations/*` | One folder per simulation, found automatically |
| `packages/core` | The simulation contract, the fixed-step runner, seeded randomness. Imports nothing of ours |

The dashboard also runs the simulations' logic, to check settings and predict how long a video will be.

## Not there yet

Each step is one pull request into `main`.

| Step | Closes this gap |
| --- | --- |
| 1. Guardrails | Checks on every pull request |
| 2. `packages/services`, recipes | The dashboard imports its rules from `packages/worker`; `packages/platforms` uses the database; renders do not record their code version |
| 3. Worker API | The worker connects to the database directly, and job state is also kept in pg-boss |
| 4. Storage (Cloudflare R2) | Videos exist only on the PC that rendered them, so posting and playback need it |
| 5. Live preview in the dashboard | |
| 6. Several accounts, scheduling, approval, Instagram | One account per platform |
| 7. Retention against the event timeline | |

`marble-knockout` still imports its tunes from `marble-round`; they move to a package in step 2 (rule 7).

## Left out on purpose

Cloud rendering (one PC renders far more than can be posted), customer accounts, tRPC, TanStack Query, Redis.
Add one when a real problem needs it, and write down which.

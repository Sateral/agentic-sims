import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { db, metricSnapshots, posts, renders, storageUsage } from "@reels/db";
import type { Publisher } from "@reels/platforms";
import * as services from "../src/index";

// Runs in a database of its own, made and dropped here, on the server TEST_DATABASE_URL points to.
const server = process.env.TEST_DATABASE_URL;
const skip = server ? false : "set TEST_DATABASE_URL to a local Postgres to run these";
const name = `reels_test_${process.pid}`;

async function onServer(sql: string) {
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  await client.query(sql).finally(() => client.end());
}

/** Stands in for the bucket: what is stored, and how often it was asked for anything. */
const bucket = { files: new Map<string, Buffer>(), requests: [] as string[], broken: false };
const bucketServer = createServer(async (req, res) => {
  const key = new URL(req.url!, "http://x").pathname;
  const body = Buffer.concat(await req.toArray());
  bucket.requests.push(req.method!);
  if (bucket.broken) return res.writeHead(503).end();
  if (req.method === "PUT") bucket.files.set(key, body);
  if (req.method === "DELETE") bucket.files.delete(key);
  const file = bucket.files.get(key);
  if (req.method === "GET" && !file) return res.writeHead(404).end();
  res.writeHead(req.method === "DELETE" ? 204 : 200).end(req.method === "GET" ? file : undefined);
});

before(async () => {
  if (skip) return;
  await new Promise<void>((r) => bucketServer.listen(0, "127.0.0.1", r));
  process.env.R2_ENDPOINT = `http://127.0.0.1:${(bucketServer.address() as AddressInfo).port}`;
  process.env.R2_ACCOUNT_ID = process.env.R2_BUCKET = process.env.R2_ACCESS_KEY_ID = process.env.R2_SECRET_ACCESS_KEY = "test";
  await onServer(`create database ${name}`);
  const url = new URL(server!);
  url.pathname = name;
  // Both are set, so a .env that points at a real database is never used.
  process.env.DATABASE_URL = process.env.DATABASE_URL_DIRECT = url.href;
  await migrate(db(), { migrationsFolder: "packages/db/drizzle" });
});

after(async () => {
  if (skip) return;
  bucketServer.close();
  await db().$client.end();
  await onServer(`drop database ${name}`);
});

beforeEach(async () => {
  if (skip) return;
  await db().delete(renders);
  await db().delete(storageUsage);
  bucket.files.clear();
  bucket.requests = [];
  bucket.broken = false;
});

const recipe = { sim: "ring-escape", seed: 7, params: { rings: 5, speed: 0.1 + 0.2 }, hook: "Can it escape?" };
const add = () => services.queueRender({ recipe, overrides: { rings: 5 }, engineVersion: "v1" });
const read = async (id: string) => (await db().select().from(renders).where(eq(renders.id, id)))[0];
const report = { frames: 120, seconds: 2, finishTime: 1.5, renderSeconds: 3, timeline: { bounce: [0.5, 1], finish: [1.5] }, thumbnail: btoa("jpeg") };

const versions = { "ring-escape": "v1" };
/** Takes the next render as a worker would. */
const claim = async () => (await services.claimRender({ versions }))!;
/** What happens when a worker says nothing for too long. */
const goSilent = (id: string) => db().update(renders).set({ leaseUntil: new Date(Date.now() - 1000) }).where(eq(renders.id, id));

/** Does what the worker does with a render: takes it, stores its video and reports it done. */
async function finished() {
  const { id } = await add();
  const { lease } = await claim();
  const link = await services.uploadLink(lease, 5);
  await fetch(link.url, { method: "PUT", headers: link.headers, body: "video" });
  await services.finishRender({ lease, ...report });
  return id;
}
const usage = async () => (await db().select().from(storageUsage))[0];
const post = (renderId: string) => services.queuePost({ renderId, platform: "youtube", title: "Title", privacy: "unlisted" });

test("a queued render keeps its full recipe, and the worker gets exactly that", { skip }, async () => {
  const { id } = await add();
  const job = await claim();
  assert.deepEqual([job.id, job.recipe], [id, recipe]);
  assert.equal((await read(id)).status, "rendering");
  assert.equal(await claim(), null, "it is handed out once");
});

test("workers asking at the same time get different renders, oldest first", { skip }, async () => {
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push((await add()).id);
  assert.equal((await claim()).id, ids[0]);
  const jobs = await Promise.all(Array.from({ length: 5 }, claim));
  assert.deepEqual(jobs.flatMap((j) => j?.id ?? []).sort(), ids.slice(1).sort());
});

test("a worker only gets renders for the code it has, and retrying moves a waiting one to the new code", { skip }, async () => {
  const { id } = await add();
  assert.equal(await services.claimRender({ versions: { "ring-escape": "v2" } }), null);
  assert.deepEqual(await services.workerStatus(), { online: true, versions: { "ring-escape": "v2" } });
  await services.retryRender(id, { ...recipe, params: { rings: 6 } }, "v2");
  const job = await services.claimRender({ versions: { "ring-escape": "v2" } });
  assert.deepEqual(job?.recipe.params, { rings: 6 });
});

test("a render whose worker went silent goes to another, and the first can no longer touch it", { skip }, async () => {
  const { id } = await add();
  const first = await claim();
  await goSilent(id);
  assert.equal((await services.getRender(id))?.render.status, "queued", "shown as waiting");
  const second = await claim();
  assert.equal(second.id, id);
  assert.deepEqual(await services.reportProgress({ lease: first.lease, frames: 5, totalFrames: 10 }), { stop: true });
  await assert.rejects(services.uploadLink(first.lease, 5), services.Refused);
  await assert.rejects(services.finishRender({ lease: first.lease, ...report }), services.Refused);
  await services.failRender({ lease: first.lease, error: "late", again: false });
  assert.equal((await read(id)).status, "rendering");
  await services.finishRender({ lease: second.lease, ...report });
  await services.finishRender({ lease: second.lease, ...report }); // its first answer got lost
  assert.equal((await read(id)).status, "done");
});

test("reports keep a render with its worker", { skip }, async () => {
  const { id } = await add();
  const { lease } = await claim();
  await goSilent(id);
  assert.deepEqual(await services.reportProgress({ lease, frames: 5, totalFrames: 10 }), { stop: false });
  assert.equal(await claim(), null);
  assert.equal((await read(id)).progress, 0.5);
});

test("a render that silences its worker three times fails, and one given back on purpose does not", { skip }, async () => {
  const { id } = await add();
  for (let i = 0; i < 5; i++) await services.failRender({ lease: (await claim()).lease, error: "", again: true });
  for (let i = 0; i < 3; i++) {
    assert.equal((await claim()).id, id);
    await goSilent(id);
  }
  assert.equal(await claim(), null);
  assert.match((await read(id)).error!, /stopped 3 times/);
  await services.retryRender(id, recipe, "v1");
  assert.equal((await claim()).id, id);
});

test("only a failed render can be retried", { skip }, async () => {
  const id = await finished();
  await services.retryRender(id, recipe, "v2");
  assert.equal((await read(id)).status, "done");
  assert.equal(await claim(), null, "finished work is never redone");
});

test("a finished render stores its timeline and counts, and lists leave the timeline out", { skip }, async () => {
  const id = await finished();
  const row = await read(id);
  assert.deepEqual(row.timeline, { bounce: [0.5, 1], finish: [1.5] });
  assert.deepEqual(row.eventCounts, { bounce: 2, finish: 1 });
  const [listed] = await services.listRenders();
  assert.equal(listed.render.id, id);
  assert.ok(!("timeline" in listed.render));
  assert.deepEqual(await services.renderCounts(), { done: 1 });
});

test("a video goes into storage, and can be watched through a link", { skip }, async () => {
  const id = await finished();
  assert.equal((await fetch((await services.watchLink(id))!).then((r) => r.text())), "video");
  assert.deepEqual(await services.getThumbnail(id), Buffer.from("jpeg"));
  assert.deepEqual(await services.storageStatus(), { bytes: 5, writes: 3, reads: 20 }, "counted before use, tries included");
  assert.deepEqual(bucket.requests, ["PUT", "GET"], "nothing else asks the bucket for anything");
});

test("no upload is allowed past the storage limits", { skip }, async () => {
  const { bytes, writes, reads } = services.STORAGE_LIMITS;
  const { id } = await add();
  const { lease } = await claim();
  await assert.rejects(services.uploadLink(lease, bytes + 1), /at its limit/);
  assert.equal((await read(id)).videoKey, null, "a refused upload takes no room");

  await db().insert(storageUsage).values({ month: new Date().toISOString().slice(0, 7), writes: writes - 3, reads });
  await services.uploadLink(lease, bytes - 1);
  await assert.rejects(services.uploadLink(lease, 5), /limit on storage writes/);
  assert.equal((await usage()).writes, writes);
  await services.finishRender({ lease, ...report });
  await assert.rejects(services.watchLink(id), /limit on storage reads/);

  const next = await add();
  assert.equal(await claim(), null, "and nothing is rendered that would not fit");
  assert.equal((await read(next.id)).status, "queued");
  assert.match((await services.storageProblem())!, /at its limit/, "with a reason to show");
  assert.deepEqual(bucket.requests, []);
});

test("two uploads at once cannot both take the last room", { skip }, async () => {
  await add();
  await add();
  const leases = [(await claim()).lease, (await claim()).lease];
  const results = await Promise.allSettled(leases.map((lease) => services.uploadLink(lease, services.STORAGE_LIMITS.bytes * 0.6)));
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
});

test("deleting a render removes its video, stops one that is running, and drops waiting posts", { skip }, async () => {
  const id = await finished();
  await post(id);
  await services.deleteRenders([id]);
  assert.equal(bucket.files.size, 0);
  assert.equal(await read(id), undefined);

  const running = await add();
  const { lease } = await claim();
  await services.deleteRenders([running.id]);
  assert.deepEqual(await services.reportProgress({ lease, frames: 10, totalFrames: 100 }), { stop: true });
  await assert.rejects(services.uploadLink(lease, 5), /deleted/);
  await services.failRender({ lease, error: "Deleted", again: false });
  assert.equal(await read(running.id), undefined);

  const silent = await add();
  await claim();
  await goSilent(silent.id);
  await services.deleteRenders([silent.id]);
  assert.equal(await read(silent.id), undefined, "no worker has to be around for it");
});

test("a video that cannot be deleted stays on record until it can", { skip }, async () => {
  const id = await finished();
  bucket.broken = true;
  await services.deleteRenders([id]);
  assert.equal(await services.getRender(id), null, "gone from the dashboard");
  assert.equal((await services.storageStatus()).bytes, 5, "still counted");
  bucket.broken = false;
  await services.hourlyUpkeep();
  assert.equal(bucket.files.size, 0);
  assert.equal(await read(id), undefined);
});

test("videos go when their upload failed or they are old, and stay while a post waits", { skip }, async () => {
  const half = await add();
  const { lease } = await claim();
  await services.uploadLink(lease, 5);
  await services.failRender({ lease, error: "Could not upload", again: false });
  assert.equal((await read(half.id)).videoKey, null);

  const [old, posting] = [await finished(), await finished()];
  await db().update(renders).set({ completedAt: new Date(Date.now() - 14 * 24 * 3_600_000) });
  await post(posting);
  await services.hourlyUpkeep();
  assert.equal((await read(old)).videoKey, null);
  assert.ok((await read(posting)).videoKey);
  assert.ok((await read(old)).thumbnail, "the picture stays");
  await assert.rejects(post(old), /no longer stored/);
});

/** Stands in for a platform. `send` and `check` can be replaced to go wrong. */
function platform(changes: Partial<Publisher> = {}) {
  const calls: string[] = [];
  const fake: Publisher = {
    start: async ({ privacy, bytes }) => (calls.push(`start ${privacy} ${bytes}`), `ref${calls.length}`),
    send: async (ref, video) => (calls.push(`send ${ref} ${Buffer.from(video)}`), video1),
    check: async (ref) => (calls.push(`check ${ref}`), "unfinished"),
    ...changes,
  };
  return { calls, connect: async () => fake };
}
const video1 = { id: "yt1", url: "https://youtu.be/yt1" };
const postRow = async (id: string) => (await db().select().from(posts).where(eq(posts.id, id)))[0];
const lost = async () => Promise.reject(new Error("connection lost"));

test("a post is uploaded once with the privacy that was chosen, and its video is then deleted", { skip }, async () => {
  const id = await finished();
  const { id: postId } = await post(id);
  const { calls, connect } = platform();
  await Promise.all([services.publishPost(postId, connect), services.publishPost(postId, connect)]);
  await services.publishPost(postId, connect);
  assert.deepEqual(calls, ["start unlisted 5", "send ref1 video"]);
  const row = await postRow(postId);
  assert.deepEqual([row.status, row.url, row.uploadRef], ["published", video1.url, null]);
  assert.equal(bucket.files.size, 0);
  assert.equal((await services.getRender(id))?.render.videoKey, null);
  await assert.rejects(post(id), /no longer stored/);

  await services.deleteRenders([id]);
  assert.equal(await services.getRender(id), null);
  assert.equal(await services.publishedCount(), 1, "a published post outlives its render");
});

test("when only the answer got lost, the video is found instead of sent again", { skip }, async () => {
  const { id: postId } = await post(await finished());
  await services.publishPost(postId, platform({ send: lost, check: async () => video1 }).connect);
  assert.equal((await postRow(postId)).status, "published");
});

test("posting again after a failure asks the platform first", { skip }, async () => {
  const id = await finished();
  const { id: postId } = await post(id);
  // Nobody can say what happened: the upload failed and so did asking.
  await services.publishPost(postId, platform({ send: lost, check: lost }).connect);
  assert.deepEqual([(await postRow(postId)).status, (await postRow(postId)).error], ["failed", "connection lost"]);

  const stillUnsure = platform({ check: async () => "processing" });
  assert.equal((await post(id)).id, postId, "posting again reuses the row");
  await services.publishPost(postId, stillUnsure.connect);
  assert.match((await postRow(postId)).error!, /few minutes/);
  assert.deepEqual(stillUnsure.calls, [], "nothing is sent while unsure");

  await post(id);
  const { calls, connect } = platform();
  await services.publishPost(postId, connect);
  assert.deepEqual(calls, ["check ref1", "start unlisted 5", "send ref2 video"], "sent again only once it is certain");
  assert.equal((await postRow(postId)).status, "published");
});

test("an upload the platform forgot is left to a person, who can then post it again", { skip }, async () => {
  const id = await finished();
  const { id: postId } = await post(id);
  await services.publishPost(postId, platform({ send: lost, check: async () => "unknown" }).connect);
  await post(id);
  await services.publishPost(postId, platform({ check: async () => "unknown" }).connect);
  assert.match((await postRow(postId)).error!, /Check the channel/);
  await post(id);
  await services.publishPost(postId, platform().connect);
  assert.equal((await postRow(postId)).status, "published");
});

test("a cut-off upload is settled by asking, and one that never began is started", { skip }, async () => {
  const [sent, unsent, never] = [await post(await finished()), await post(await finished()), await post(await finished())];
  const longAgo = new Date(Date.now() - 3_600_000);
  await db().update(posts).set({ status: "uploading", startedAt: longAgo, uploadRef: "arrived" }).where(eq(posts.id, sent.id));
  await db().update(posts).set({ status: "uploading", startedAt: longAgo, uploadRef: "half" }).where(eq(posts.id, unsent.id));
  await db().update(posts).set({ createdAt: longAgo }).where(eq(posts.id, never.id));
  const running = await post(await finished());
  await db().update(posts).set({ status: "uploading", startedAt: new Date(), uploadRef: "busy" }).where(eq(posts.id, running.id));

  const { calls, connect } = platform({ check: async (ref) => (ref === "arrived" ? video1 : "unfinished") });
  await services.finishCutOffPosts(connect);
  assert.equal((await postRow(sent.id)).status, "published");
  assert.match((await postRow(unsent.id)).error!, /nothing was published/);
  assert.equal((await postRow(never.id)).status, "published");
  assert.equal((await postRow(running.id)).status, "uploading", "one that is under way is left alone");
  assert.equal(calls.filter((c) => c.startsWith("send")).length, 1);
});

test("analytics count each post's newest measurement, and add up to it day by day", { skip }, async () => {
  const HOUR = 3_600_000;
  const day = (back: number, hour: number) => new Date(Math.floor(Date.now() / (24 * HOUR)) * 24 * HOUR - back * 24 * HOUR + hour * HOUR);
  const published = async (sim: string, at: Date, counts: [at: Date, views: number][]) => {
    const [render] = await db().insert(renders).values({ sim, status: "done" }).returning();
    const [row] = await db().insert(posts).values({ renderId: render.id, platform: "youtube", status: "published", title: sim, publishedAt: at }).returning();
    if (counts.length) await db().insert(metricSnapshots).values(counts.map(([takenAt, views]) => ({ postId: row.id, takenAt, views, likes: views / 10 })));
  };
  await published("maze-race", day(3, 1), [[day(3, 2), 100], [day(3, 23), 200], [day(1, 5), 150]]); // platforms take views back at times
  await published("ring-escape", day(2, 1), [[day(2, 3), 50], [day(1, 0), 70]]);
  await published("ring-escape", day(2, 2), []);
  await published("maze-race", day(40, 0), [[day(39, 0), 9990]]);

  const all = await services.getAnalytics({ range: "30", group: "sim" });
  assert.deepEqual(all.rows.map((r) => [r.sim, r.views, r.likes, r.measuredAt]), [["ring-escape", 0, 0, null], ["ring-escape", 70, 7, day(1, 0)], ["maze-race", 150, 15, day(1, 5)]]);
  assert.deepEqual(all.daily.map((d) => d.views), [200, 250, 220, 220]);
  assert.deepEqual(all.byGroup, [{ label: "maze-race", posts: 1, avgViews: 150 }, { label: "ring-escape", posts: 2, avgViews: 35 }]);
  assert.equal(all.totals.views, 220);
  const one = await services.getAnalytics({ range: "30", group: "sim", sim: "ring-escape" });
  assert.deepEqual(one.daily.map((d) => d.views), [50, 70, 70]);
});

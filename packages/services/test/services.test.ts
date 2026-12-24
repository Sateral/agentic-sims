import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { db, posts, renders, storageUsage } from "@reels/db";
import type { Publisher } from "@reels/platforms";
import * as services from "../src/index";
import { queue, RENDER_QUEUE } from "../src/queue";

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
  await services.closeQueue();
  await db().$client.end();
  await onServer(`drop database ${name}`);
});

beforeEach(async () => {
  if (skip) return;
  await db().delete(renders);
  await db().delete(storageUsage);
  await (await queue()).deleteAllJobs(RENDER_QUEUE);
  bucket.files.clear();
  bucket.requests = [];
  bucket.broken = false;
});

const recipe = { sim: "ring-escape", seed: 7, params: { rings: 5, speed: 0.1 + 0.2 }, hook: "Can it escape?" };
const add = () => services.queueRender({ recipe, overrides: { rings: 5 }, engineVersion: "v1" });
const read = async (id: string) => (await db().select().from(renders).where(eq(renders.id, id)))[0];
const report = { frames: 120, seconds: 2, finishTime: 1.5, renderSeconds: 3, timeline: { bounce: [0.5, 1], finish: [1.5] }, thumbnail: Buffer.from("jpeg") };

/** Does what the worker does with a render: takes it, stores its video and reports it done. */
async function finished() {
  const { id } = await add();
  await services.startRender(id, () => "v1");
  const link = await services.uploadLink(id, 5);
  await fetch(link.url, { method: "PUT", headers: link.headers, body: "video" });
  await services.finishRender(id, report);
  return id;
}
const usage = async () => (await db().select().from(storageUsage))[0];
const post = (renderId: string) => services.queuePost({ renderId, platform: "youtube", title: "Title", privacy: "unlisted" });

test("a queued render keeps its full recipe, and the worker gets exactly that", { skip }, async () => {
  const { id } = await add();
  assert.equal((await (await queue()).fetch(RENDER_QUEUE)).length, 1);
  assert.deepEqual(await services.startRender(id, () => "v1"), { id, ...recipe });
  assert.equal((await read(id)).status, "rendering");
});

test("a worker with other simulation code refuses, and retrying fixes the version", { skip }, async () => {
  const { id } = await add();
  assert.equal(await services.startRender(id, () => "v2"), null);
  assert.match((await read(id)).error!, /git pull/);
  await services.retryRender(id, { ...recipe, params: { rings: 6 } }, "v2");
  assert.deepEqual((await services.startRender(id, () => "v2"))?.params, { rings: 6 });
});

test("only a failed render can be retried", { skip }, async () => {
  const id = await finished();
  await services.retryRender(id, recipe, "v2");
  assert.equal((await read(id)).status, "done");
  assert.equal(await services.startRender(id, () => "v1"), null, "finished work is never redone");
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
  await services.startRender(id, () => "v1");
  await assert.rejects(services.uploadLink(id, bytes + 1), /at its limit/);
  assert.equal((await read(id)).videoKey, null, "a refused upload takes no room");

  await db().insert(storageUsage).values({ month: new Date().toISOString().slice(0, 7), writes: writes - 3, reads });
  await services.uploadLink(id, bytes - 1);
  await assert.rejects(services.uploadLink(id, 5), /limit on storage writes/);
  assert.equal((await usage()).writes, writes);
  await services.finishRender(id, report);
  await assert.rejects(services.watchLink(id), /limit on storage reads/);

  const next = await add();
  assert.equal(await services.startRender(next.id, () => "v1"), null, "and nothing is rendered that would not fit");
  assert.match((await read(next.id)).error!, /at its limit/);
  assert.deepEqual(bucket.requests, []);
});

test("two uploads at once cannot both take the last room", { skip }, async () => {
  const ids = [(await add()).id, (await add()).id];
  for (const id of ids) await services.startRender(id, () => "v1");
  const results = await Promise.allSettled(ids.map((id) => services.uploadLink(id, services.STORAGE_LIMITS.bytes * 0.6)));
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
});

test("deleting a render removes its video, stops one that is running, and drops waiting posts", { skip }, async () => {
  const id = await finished();
  await post(id);
  await services.deleteRenders([id]);
  assert.equal(bucket.files.size, 0);
  assert.equal(await read(id), undefined);

  const running = await add();
  await services.startRender(running.id, () => "v1");
  await services.deleteRenders([running.id]);
  assert.equal(await services.reportProgress(running.id, 10, 100), true, "the worker is told to stop");
  await assert.rejects(services.uploadLink(running.id, 5), /deleted/);
  await services.failRender(running.id, "Deleted");
  assert.equal(await read(running.id), undefined);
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
  await services.startRender(half.id, () => "v1");
  await services.uploadLink(half.id, 5);
  await services.failRender(half.id, "Could not upload");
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

test("a row without a recipe, from an older version, fails with a reason", { skip }, async () => {
  const [old] = await db().insert(renders).values({ sim: "ring-escape", seed: 1 }).returning();
  assert.equal(await services.startRender(old.id, () => "v1"), null);
  assert.match((await read(old.id)).error!, /Retry render/);
});

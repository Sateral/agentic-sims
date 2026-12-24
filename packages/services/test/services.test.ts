import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { db, posts, renders } from "@reels/db";
import * as services from "../src/index";
import { QUEUES, queue } from "../src/queue";

// Runs in a database of its own, made and dropped here, on the server TEST_DATABASE_URL points to.
const server = process.env.TEST_DATABASE_URL;
const skip = server ? false : "set TEST_DATABASE_URL to a local Postgres to run these";
const name = `reels_test_${process.pid}`;

async function onServer(sql: string) {
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  await client.query(sql).finally(() => client.end());
}

before(async () => {
  if (skip) return;
  await onServer(`create database ${name}`);
  const url = new URL(server!);
  url.pathname = name;
  // Both are set, so a .env that points at a real database is never used.
  process.env.DATABASE_URL = process.env.DATABASE_URL_DIRECT = url.href;
  await migrate(db(), { migrationsFolder: "packages/db/drizzle" });
});

after(async () => {
  if (skip) return;
  await services.closeQueue();
  await db().$client.end();
  await onServer(`drop database ${name}`);
});

beforeEach(async () => {
  if (skip) return;
  await db().delete(renders);
  for (const q of Object.values(QUEUES)) await (await queue()).deleteAllJobs(q);
});

const recipe = { sim: "ring-escape", seed: 7, params: { rings: 5, speed: 0.1 + 0.2 }, hook: "Can it escape?" };
const add = () => services.queueRender({ recipe, overrides: { rings: 5 }, engineVersion: "v1" });
const read = async (id: string) => (await db().select().from(renders).where(eq(renders.id, id)))[0];
const waiting = async (q: string) => (await (await queue()).fetch(q)).length;

const videoIn = () => {
  const file = join(mkdtempSync(join(tmpdir(), "reels-test-")), "video.mp4");
  writeFileSync(file, "video");
  return file;
};
const report = (file: string) => ({
  frames: 120, file, fileBytes: 5, seconds: 2, finishTime: 1.5, renderSeconds: 3, timeline: { bounce: [0.5, 1], finish: [1.5] },
});
async function finished() {
  const { id } = await add();
  await services.startRender(id, () => "v1");
  const file = videoIn();
  await services.finishRender(id, report(file));
  return { id, file };
}
const post = (renderId: string) => services.queuePost({ renderId, platform: "youtube", title: "Title", privacy: "unlisted" });

test("a queued render keeps its full recipe, and the worker gets exactly that", { skip }, async () => {
  const { id } = await add();
  assert.equal(await waiting(QUEUES.render), 1);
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
  const { id } = await finished();
  await services.retryRender(id, recipe, "v2");
  assert.equal((await read(id)).status, "done");
  assert.equal(await services.startRender(id, () => "v1"), null, "finished work is never redone");
});

test("a finished render stores its timeline and counts, and lists leave the timeline out", { skip }, async () => {
  const { id } = await finished();
  const row = await read(id);
  assert.deepEqual(row.timeline, { bounce: [0.5, 1], finish: [1.5] });
  assert.deepEqual(row.eventCounts, { bounce: 2, finish: 1 });
  const [listed] = await services.listRenders();
  assert.equal(listed.render.id, id);
  assert.ok(!("timeline" in listed.render));
  assert.deepEqual(await services.renderCounts(), { done: 1 });
});

test("deleting a render removes its file, stops one that is running, and drops waiting uploads", { skip }, async () => {
  const { id, file } = await finished();
  await post(id);
  await services.deleteRenders([id]);
  assert.ok(!existsSync(file));
  assert.equal(await read(id), undefined);

  const running = await add();
  await services.startRender(running.id, () => "v1");
  await services.deleteRenders([running.id]);
  assert.equal(await services.reportProgress(running.id, 10, 100), true, "the worker is told to stop");
  await services.abandonRender(running.id);
  assert.equal(await read(running.id), undefined);
});

test("a published post survives deleting its render", { skip }, async () => {
  const { id } = await finished();
  const { id: postId } = await post(id);
  await services.publishPost(postId, async () => ({ id: "yt1", url: "https://youtu.be/yt1" }));
  await services.deleteRenders([id]);
  assert.equal(await services.getRender(id), null);
  assert.equal(await services.publishedCount(), 1);
});

test("a post is uploaded once with the privacy that was chosen, however often its job runs", { skip }, async () => {
  const { id } = await finished();
  const { id: postId } = await post(id);
  const uploads: unknown[] = [];
  const publish: typeof services.publishTo = async (platform, upload) => {
    uploads.push([platform, upload.privacy]);
    return { id: "yt1", url: "https://youtu.be/yt1" };
  };
  await services.publishPost(postId, publish);
  await services.publishPost(postId, publish);
  assert.deepEqual(uploads, [["youtube", "unlisted"]]);
  await assert.rejects(post(id), /already has a youtube post/);
});

test("a failed upload is not tried again until someone posts it again", { skip }, async () => {
  const { id } = await finished();
  const { id: postId } = await post(id);
  await assert.rejects(services.publishPost(postId, async () => Promise.reject(new Error("quota"))), /quota/);
  let uploads = 0;
  const publish = async () => ({ id: `yt${++uploads}`, url: "https://youtu.be/yt" });
  await services.publishPost(postId, publish);
  assert.equal(uploads, 0);
  assert.equal((await post(id)).id, postId, "posting again reuses the row");
  await services.publishPost(postId, publish);
  const [row] = await db().select().from(posts).where(eq(posts.id, postId));
  assert.deepEqual([row.status, row.error, uploads], ["published", null, 1]);
});

test("a row without a recipe, from an older version, fails with a reason", { skip }, async () => {
  const [old] = await db().insert(renders).values({ sim: "ring-escape", seed: 1 }).returning();
  assert.equal(await services.startRender(old.id, () => "v1"), null);
  assert.match((await read(old.id)).error!, /Retry render/);
});

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { resumableUploads } from "../src/youtube";

// A server that answers like YouTube, reached by sending googleapis.com requests to it.
let answer: { status: number; headers?: Record<string, string>; body?: unknown };
let asked: { method?: string; headers: IncomingHttpHeaders; body: string };
const server = createServer(async (req, res) => {
  asked = { method: req.method, headers: req.headers, body: Buffer.concat(await req.toArray()).toString() };
  res.writeHead(answer.status, answer.headers).end(answer.body ? JSON.stringify(answer.body) : undefined);
});
const realFetch = globalThis.fetch;
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (url, init) => realFetch(String(url).replace("https://www.googleapis.com", local), init);
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

const youtube = resumableUploads("token");
const session = "https://www.googleapis.com/upload/session";
const short = { id: "abc", url: "https://www.youtube.com/shorts/abc" };

test("an upload announces its details and size, then sends the video", async () => {
  answer = { status: 200, headers: { location: session } };
  assert.equal(await youtube.start({ title: "T".repeat(120), description: "D", privacy: "unlisted", bytes: 5 }), session);
  assert.equal(asked.headers["x-upload-content-length"], "5");
  const { snippet, status } = JSON.parse(asked.body);
  assert.deepEqual([snippet.title.length, snippet.description, status.privacyStatus], [100, "D", "unlisted"]);

  answer = { status: 201, body: { id: "abc" } };
  assert.deepEqual(await youtube.send(session, new TextEncoder().encode("video")), short);
  assert.deepEqual([asked.method, asked.body, asked.headers["content-length"], asked.headers.authorization], ["PUT", "video", "5", "Bearer token"]);
});

test("YouTube's reason for refusing is passed on", async () => {
  answer = { status: 403, body: { error: { message: "The user has exceeded the number of videos they may upload." } } };
  await assert.rejects(youtube.start({ title: "T", description: "", privacy: "private", bytes: 5 }), /exceeded the number of videos/);
});

test("asking what became of an upload tells every outcome apart", async () => {
  const check = (status: number, headers?: Record<string, string>, body?: unknown) => {
    answer = { status, headers, body };
    return youtube.check(session, 5);
  };
  assert.deepEqual(await check(201, {}, { id: "abc" }), short);
  assert.deepEqual([asked.headers["content-range"], asked.headers["content-length"]], ["bytes */5", "0"]);
  assert.equal(await check(308), "unfinished");
  assert.equal(await check(308, { range: "bytes=0-2" }), "unfinished");
  assert.equal(await check(308, { range: "bytes=0-4" }), "processing");
  assert.equal(await check(404), "unknown");
  assert.equal(await check(400), "unfinished");
  await assert.rejects(check(503), /HTTP 503/);
  await assert.rejects(check(401), /HTTP 401/);
});

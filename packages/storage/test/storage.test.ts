import { test } from "node:test";
import assert from "node:assert/strict";
import { Storage } from "../src/index";

const storage = new Storage({ endpoint: "https://account.r2.cloudflarestorage.com", bucket: "b", accessKeyId: "id", secretAccessKey: "very-secret" });

test("an upload link fixes the size and the free storage class, and expires", async () => {
  const { url, headers } = await storage.uploadLink("renders/1.mp4", 5, 60);
  const { pathname, searchParams } = new URL(url);
  assert.equal(pathname, "/b/renders/1.mp4");
  assert.equal(searchParams.get("X-Amz-SignedHeaders"), "content-length;content-type;host;x-amz-storage-class");
  assert.equal(searchParams.get("X-Amz-Expires"), "60");
  assert.equal(headers["x-amz-storage-class"], "STANDARD");
  assert.ok(!url.includes("very-secret"));
});

test("a request that fails is sent once, as every one of them counts", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await assert.rejects(storage.download("renders/1.mp4"), /HTTP 503/);
  await assert.rejects(storage.remove("renders/1.mp4"), /HTTP 503/);
  assert.equal(fetch.mock.callCount(), 2);
});

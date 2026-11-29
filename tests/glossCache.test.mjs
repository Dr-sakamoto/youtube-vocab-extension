import { test } from "node:test";
import assert from "node:assert/strict";
import { cueKey, trackCacheKey, upsertGlossCache } from "../src/lib/glossCache.ts";

test("字幕トラックごとに分けて保存する", () => {
  assert.equal(trackCacheKey("abc", "en", true), "abc:en:asr:v2");
  assert.equal(trackCacheKey("abc", "en", false), "abc:en:std:v2");
  assert.equal(trackCacheKey("abc", null, false), "abc::std:v2");
  assert.equal(cueKey(1200, 3), "1200:3");
});

test("書き込み・上書きし、上限を超えたら古いトラックから捨てる", () => {
  let cache = {};
  cache = upsertGlossCache(cache, "a", { "0:0": ["run", "経営する"] }, 1, 2);
  cache = upsertGlossCache(cache, "b", {}, 2, 2);
  cache = upsertGlossCache(cache, "a", { "0:0": ["run", "走る"] }, 3, 2);
  assert.deepEqual(Object.keys(cache).sort(), ["a", "b"]);
  assert.deepEqual(cache.a, { savedAt: 3, g: { "0:0": ["run", "走る"] } });
  cache = upsertGlossCache(cache, "c", {}, 4, 2);
  assert.deepEqual(Object.keys(cache).sort(), ["a", "c"]); // いちばん古い b を捨てる
});

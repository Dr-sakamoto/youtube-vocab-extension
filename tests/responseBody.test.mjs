import { test } from "node:test";
import assert from "node:assert/strict";
import { readResponseBody } from "../src/lib/responseBody.ts";

test("文字列の応答はそのまま読む", () => {
  assert.equal(readResponseBody({ responseType: "", response: "x", responseText: "{}" }), "{}");
  assert.equal(readResponseBody({ responseType: "text", response: "x", responseText: "a" }), "a");
});

test("JSON・バイト列で受け取った応答も文字列に戻す", () => {
  assert.equal(readResponseBody({ responseType: "json", response: { events: [] } }), '{"events":[]}');
  const bytes = new TextEncoder().encode('{"events":[]}').buffer;
  assert.equal(readResponseBody({ responseType: "arraybuffer", response: bytes }), '{"events":[]}');
});

test("読めない形は null", () => {
  assert.equal(readResponseBody({ responseType: "blob", response: {} }), null);
  assert.equal(readResponseBody({ responseType: "json", response: null }), null);
  assert.equal(readResponseBody({ responseType: "arraybuffer", response: "x" }), null);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { isCaptionsMessage, MESSAGE_SOURCE } from "../src/lib/messages.ts";

test("自分のフックからのメッセージだけを受け取る", () => {
  assert.equal(isCaptionsMessage({ source: MESSAGE_SOURCE, type: "captions", url: "u", body: "b" }), true);
  assert.equal(isCaptionsMessage({ source: "other", type: "captions", url: "u", body: "b" }), false);
  assert.equal(isCaptionsMessage({ source: MESSAGE_SOURCE, type: "captions", url: 1, body: "b" }), false);
  assert.equal(isCaptionsMessage(null), false);
  assert.equal(isCaptionsMessage("captions"), false);
});

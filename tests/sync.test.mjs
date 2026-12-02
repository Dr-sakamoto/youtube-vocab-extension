import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatSyncCode,
  generateSyncCode,
  mergeWordStats,
  normalizeSyncCode,
  readSyncCodeFromHash,
  sameWordStats,
  syncLink,
} from "../src/lib/sync.ts";

// 合わせ方は vocab-app の lib/extensionSync.ts（tests/extensionSync.test.mjs）と同じでなければ
// ならない（端末とサーバーで結果が食い違うと、同期のたびに記録が行ったり来たりする）。

test("同期コードは20文字で、読み違えやすい文字を使わない", () => {
  let seed = 0;
  const random = (n) => Uint8Array.from({ length: n }, () => (seed = (seed * 37 + 11) % 256));
  const code = generateSyncCode(random);
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{20}$/);
  assert.equal(normalizeSyncCode(code), code);
});

test("入力されたコードは区切り・小文字・読み違えやすい文字を揃える", () => {
  assert.equal(normalizeSyncCode("abcd-efgh-jkmn-pqrs-tvwx"), "ABCDEFGHJKMNPQRSTVWX");
  assert.equal(normalizeSyncCode("0O1I-L234-5678-9ABC-DEFG"), "0011123456789ABCDEFG");
  assert.equal(normalizeSyncCode(" ABCD EFGH JKMN PQRS TVWX "), "ABCDEFGHJKMNPQRSTVWX");
  assert.equal(normalizeSyncCode("ABCD"), null);
  assert.equal(normalizeSyncCode("ABCD-EFGH-JKMN-PQRS-TVWU"), null);
  assert.equal(normalizeSyncCode(null), null);
});

test("見せるときは4文字ずつ区切り、リンクからも読める", () => {
  const code = "ABCDEFGHJKMNPQRSTVWX";
  assert.equal(formatSyncCode(code), "ABCD-EFGH-JKMN-PQRS-TVWX");
  const link = syncLink(code);
  assert.equal(link, "https://m.youtube.com/#yve-sync=ABCD-EFGH-JKMN-PQRS-TVWX");
  assert.equal(readSyncCodeFromHash(new URL(link).hash), code);
  assert.equal(readSyncCodeFromHash(""), null);
  assert.equal(readSyncCodeFromHash("#yve-sync=short"), null);
});

test("語ごとに最後に解答したのが新しいほうを残す", () => {
  const pc = {
    a: { correct: 5, wrong: 0, lastAnswered: 100 },
    b: { correct: 1, wrong: 0, lastAnswered: 300 },
  };
  const phone = {
    a: { correct: 1, wrong: 1, lastAnswered: 200, correctStreak: 0 },
    b: { correct: 9, wrong: 0, lastAnswered: 100 },
    c: { correct: 1, wrong: 0, lastAnswered: 50 },
  };
  assert.deepEqual(mergeWordStats(pc, phone), { a: phone.a, b: pc.b, c: phone.c });
});

test("どちらから合わせても、何度合わせても同じ結果になる", () => {
  const x = { a: { correct: 2, wrong: 0 }, b: { correct: 1, wrong: 0, lastAnswered: 10 } };
  const y = { a: { correct: 3, wrong: 0 }, b: { correct: 2, wrong: 0, lastAnswered: 10 } };
  const xy = mergeWordStats(x, y);
  assert.deepEqual(xy, mergeWordStats(y, x));
  assert.deepEqual(mergeWordStats(xy, x), xy);
  assert.deepEqual(xy, { a: y.a, b: y.b });
});

test("合わせても変わらなければ同じとみなす（保存し直さない）", () => {
  const x = { a: { correct: 2, wrong: 0, lastAnswered: 5 } };
  assert.equal(sameWordStats(x, mergeWordStats(x, {})), true);
  assert.equal(sameWordStats(x, { a: { correct: 3, wrong: 0, lastAnswered: 6 } }), false);
  assert.equal(sameWordStats(x, {}), false);
});

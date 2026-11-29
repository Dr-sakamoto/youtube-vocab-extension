import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGlossBatches, BATCH_LINES, MAX_WORDS_PER_LINE } from "../src/lib/glossBatches.ts";

const e = (id) => ({ id, target: id, answers: ["x"] });
const line = (text, ...ids) => ({
  text,
  segments: ids.length ? ids.flatMap((id) => [{ text: id, entry: e(id) }, { text: " " }]) : [{ text }],
});
const all = () => true;

test("訳を添える語を含む行だけを、今の位置から順に送る", () => {
  const lines = [line("a", "w0"), line("plain"), line("b", "w2"), line("c", "w3")];
  const [batch] = buildGlossBatches(lines, 2, all);
  assert.deepEqual(batch.map((l) => l.cueIndex), [2, 3, 0]);
  assert.deepEqual(batch[0], { cueIndex: 2, text: "b", words: ["w2"], segIndexes: [0] });
});

test("訳を出さない語（定着済みなど）は頼まない", () => {
  const lines = [line("a", "keep", "skip")];
  const [batch] = buildGlossBatches(lines, 0, (entry) => entry.id !== "skip");
  assert.deepEqual(batch[0].words, ["keep"]);
  assert.deepEqual(buildGlossBatches([line("a", "skip")], 0, (x) => x.id !== "skip"), []);
});

test("API の上限に合わせて区切る（行数・1行の語数・行の長さ）", () => {
  const many = Array.from({ length: BATCH_LINES + 3 }, (_, i) => line(`l${i}`, `w${i}`));
  assert.deepEqual(buildGlossBatches(many, 0, all).map((b) => b.length), [BATCH_LINES, 3]);
  const crowded = line("x", ...Array.from({ length: 20 }, (_, i) => `w${i}`));
  assert.equal(buildGlossBatches([crowded], 0, all)[0][0].words.length, MAX_WORDS_PER_LINE);
  assert.deepEqual(buildGlossBatches([{ ...line("y", "w"), text: "y".repeat(301) }], 0, all), []);
});

test("開始位置が範囲外でも壊れない", () => {
  const lines = [line("a", "w0"), line("b", "w1")];
  assert.deepEqual(buildGlossBatches(lines, 99, all)[0].map((l) => l.cueIndex), [0, 1]);
  assert.deepEqual(buildGlossBatches(lines, -5, all)[0].map((l) => l.cueIndex), [0, 1]);
});

test("頼み済みの行は除き、シーク後の位置から選び直せる", () => {
  const lines = Array.from({ length: 6 }, (_, i) => line(`l${i}`, `w${i}`));
  const requested = new Set([0, 1, 2]);
  // 4行目へシークした：4,5 → まだ頼んでいない前の行（3）の順
  assert.deepEqual(buildGlossBatches(lines, 4, all, requested)[0].map((l) => l.cueIndex), [4, 5, 3]);
  assert.deepEqual(buildGlossBatches(lines, 0, all, new Set([0, 1, 2, 3, 4, 5])), []);
});

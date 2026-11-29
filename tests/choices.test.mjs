import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChoices, CHOICE_COUNT, glossKind } from "../src/lib/choices.ts";

let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test("訳の種類をおおまかに見分ける", () => {
  assert.equal(glossKind("避けられない"), "adjective");
  assert.equal(glossKind("急進的な"), "adjective");
  assert.equal(glossKind("反抗する"), "verb");
  assert.equal(glossKind("摂取する"), "verb");
  assert.equal(glossKind("道徳"), "noun");
});

const pool = ["深刻な", "急進的な", "鋭い", "道徳", "批評", "状況", "反抗する", "策定する", "従う", "避けられない"];

test("正解1つと誤答3つ、正解の位置が合っている", () => {
  const { options, correctIndex } = buildChoices("避けられない", [], pool, random);
  assert.equal(options.length, CHOICE_COUNT);
  assert.equal(options[correctIndex], "避けられない");
  assert.equal(new Set(options).size, CHOICE_COUNT);
});

test("誤答は同じ種類の訳を優先する", () => {
  const { options, correctIndex } = buildChoices("深刻な", [], pool, random);
  const wrong = options.filter((_, i) => i !== correctIndex);
  assert.ok(wrong.every((w) => glossKind(w) === "adjective"), wrong.join(","));
});

test("正解と同じ・含む含まれる訳、正解扱いの訳は誤答にしない", () => {
  for (let k = 0; k < 20; k++) {
    const { options } = buildChoices("状況", ["事情"], [...pool, "周囲の状況", "事情", "状況"], random);
    assert.ok(!options.includes("周囲の状況"));
    assert.ok(!options.includes("事情"));
    assert.equal(options.filter((o) => o === "状況").length, 1);
  }
});

test("同じ種類が足りなければ他の種類で補う", () => {
  const { options } = buildChoices("道徳", [], ["深刻な", "反抗する", "鋭い", "従う"], random);
  assert.equal(options.length, CHOICE_COUNT);
});

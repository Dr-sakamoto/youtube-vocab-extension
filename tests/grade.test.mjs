import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeAnswer, normalizeAnswer } from "../src/lib/grade.ts";
import { applyAnswer, isRetained } from "../src/lib/mastery.ts";

test("正規化は vocab-app と同じ（カタカナ→ひらがな・全角半角・記号・括弧注記）", () => {
  assert.equal(normalizeAnswer(" （データを）検索する "), "検索する");
  assert.equal(normalizeAnswer("ドル"), "どる");
  assert.equal(normalizeAnswer("ＡＢＣ　です。"), "abcです");
});

test("完全一致は exact", () => {
  assert.deepEqual(gradeAnswer("深刻な", ["深刻な"]), { status: "exact", correct: true });
  assert.deepEqual(gradeAnswer("不可避の", ["避けられない", "不可避の"]), { status: "exact", correct: true });
});

test("先頭の助詞・末尾の「こと」・含む含まれるは close で正解", () => {
  assert.equal(gradeAnswer("摂取する", ["を摂取する"]).status, "close");
  assert.equal(gradeAnswer("批評すること", ["批評する"]).status, "close");
  assert.equal(gradeAnswer("周囲の状況", ["状況"]).status, "close");
  assert.equal(gradeAnswer("状況", ["周囲の状況"]).status, "close");
});

test("1文字だけの部分一致は認めない・別の語は不正解・空欄は blank", () => {
  assert.equal(gradeAnswer("状", ["状況"]).correct, false);
  assert.deepEqual(gradeAnswer("走る", ["深刻な"]), { status: "wrong", correct: false });
  assert.deepEqual(gradeAnswer("  ", ["深刻な"]), { status: "blank", correct: false });
});

test("回答を習得記録に反映する", () => {
  const a = applyAnswer(undefined, true, 10);
  assert.deepEqual(a, { correct: 1, wrong: 0, correctStreak: 1, lastAnswered: 10 });
  const b = applyAnswer(a, true, 20);
  assert.equal(isRetained(b), true);
  const c = applyAnswer(b, false, 30);
  assert.deepEqual(c, { correct: 2, wrong: 1, correctStreak: 0, lastAnswered: 30 });
  // 誤答1回は正解2回で取り返せている（vocab-app と同じ基準）ので、まだ定着のまま
  assert.equal(isRetained(c), true);
  const d = applyAnswer(c, false, 40);
  assert.equal(isRetained(d), false);
});

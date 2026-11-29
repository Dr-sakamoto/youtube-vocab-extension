import { test } from "node:test";
import assert from "node:assert/strict";
import { headwords, shortGloss, MAX_GLOSS_LENGTH } from "../src/lib/ejdict.ts";
import { annotateLine, buildDictionary, generalId } from "../src/lib/dictionary.ts";
import { isStudyTarget, EASY_RANK_LIMIT } from "../src/lib/mastery.ts";

test("EJDict の訳から、最初の意味の強調語を取り出す", () => {
  assert.equal(shortGloss("〈C〉《複数形で》(人や行動に影響を及ぼす)『状況』,『環境』,周囲の事情 / 〈C〉(特定の)事情"), "状況");
  assert.equal(shortGloss("『走る』,駆ける / 〈人が〉(…に)『急ぐ』"), "走る");
});

test("強調が無ければ先頭の語、注記は外す", () => {
  assert.equal(shortGloss("(話が)変な,妙な / 不思議な"), "変な");
  assert.equal(shortGloss("{名}哲学;人生観"), "哲学");
});

test("日本語を含まない訳・参照だけの訳は使わない", () => {
  assert.equal(shortGloss("=them"), null);
  assert.equal(shortGloss("dollar[s]"), null);
});

test("長すぎる訳は切り詰める", () => {
  const g = shortGloss("あいうえおかきくけこさしすせそ");
  assert.equal(g.length, MAX_GLOSS_LENGTH + 1);
  assert.ok(g.endsWith("…"));
});

test("見出し：異表記を分け、固有名詞・記号入りは除く", () => {
  assert.deepEqual(headwords("color,colour"), ["color", "colour"]);
  assert.deepEqual(headwords("Wagner"), []);
  assert.deepEqual(headwords("$"), []);
  assert.deepEqual(headwords("take off"), ["take off"]);
  assert.deepEqual(headwords("don't"), []); // 短縮形は除く
});

test("一般語は vocab-app の語彙より後ろ（同じ見出しなら vocab-app を使う）", () => {
  const dict = buildDictionary(
    [{ id: "adhere:verb", target: "adhere", answers: ["従う"] }],
    { adhere: ["くっつく", 24482], rebel: ["反逆者", 5457], the: ["その", 3] },
  );
  const marks = annotateLine("They rebelled and adhere to the rule", dict)
    .filter((s) => s.entry)
    .map((s) => [s.text, s.entry.id, s.entry.answers[0]]);
  assert.deepEqual(marks, [
    ["rebelled", generalId("rebel"), "反逆者"],
    ["adhere", "adhere:verb", "従う"],
    ["the", generalId("the"), "その"],
  ]);
});

test("学習の対象：vocab-app の語彙はすべて、一般語は易しい語を除く", () => {
  assert.equal(isStudyTarget({}), true);
  assert.equal(isStudyTarget({ rank: 300 }), false); // vocab-app の語でも易しければ除く
  assert.equal(isStudyTarget({ general: true, rank: 3 }), false);
  assert.equal(isStudyTarget({ general: true, rank: EASY_RANK_LIMIT }), false);
  assert.equal(isStudyTarget({ general: true, rank: EASY_RANK_LIMIT + 1 }), true);
  assert.equal(isStudyTarget({ general: true, rank: 0 }), true); // 頻度表に無いまれな語
  assert.equal(isStudyTarget({ general: true, rank: 500 }, 100), true); // 線はレベルで変えられる
});

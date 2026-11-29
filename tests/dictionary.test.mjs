import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { annotateLine, buildDictionary, glossOf } from "../src/lib/dictionary.ts";
import { lemmaCandidates, tokenize } from "../src/lib/tokenize.ts";

const dict = buildDictionary([
  { id: "inevitable:adjective", target: "inevitable", answers: ["避けられない"] },
  { id: "alleviate:verb", target: "alleviate", answers: ["和らげる"] },
  { id: "take:verb", target: "take", answers: ["取る"] },
  { id: "take-in:phrasal-verb", target: "take in", answers: ["吸収する"] },
  { id: "digest:verb", target: "digest", answers: ["消化する"] },
  { id: "digest:noun", target: "digest", answers: ["要約"] },
  { id: "scrutinize:verb", target: "scrutinize", answers: ["綿密に調べる"] },
  { id: "stop:verb", target: "stop", answers: ["止める"] },
]);

const marked = (line) =>
  annotateLine(line, dict)
    .map((s) => (s.entry ? `[${s.text}=${s.entry.id}]` : s.text))
    .join("");

test("分割しても元の文字列に戻る", () => {
  const line = "Well, it's inevitable — isn't it?";
  assert.equal(tokenize(line).map((t) => t.text).join(""), line);
  assert.equal(annotateLine(line, dict).map((s) => s.text).join(""), line);
});

test("辞書にある語に印を付ける（大文字・語形変化も拾う）", () => {
  assert.equal(marked("Inevitable."), "[Inevitable=inevitable:adjective].");
  assert.equal(marked("it alleviates pain"), "it [alleviates=alleviate:verb] pain");
  assert.equal(marked("they alleviated it"), "they [alleviated=alleviate:verb] it");
  assert.equal(marked("scrutinizing"), "[scrutinizing=scrutinize:verb]");
  assert.equal(marked("stopped"), "[stopped=stop:verb]");
});

test("句動詞を単語より優先する", () => {
  assert.equal(marked("Plants take in water"), "Plants [take in=take-in:phrasal-verb] water");
  assert.equal(marked("taking in"), "[taking in=take-in:phrasal-verb]");
  assert.equal(marked("take it"), "[take=take:verb] it");
});

test("記号をまたいで句動詞にしない", () => {
  assert.equal(marked("take, in"), "[take=take:verb], in");
});

test("見出しが重複する語は先に出たほうを使う", () => {
  assert.equal(marked("digest"), "[digest=digest:verb]");
});

test("見出し語の候補：短すぎる語幹には戻さない", () => {
  assert.deepEqual(lemmaCandidates("sing"), ["sing"]);
  assert.ok(lemmaCandidates("studies").includes("study"));
  assert.ok(lemmaCandidates("running").includes("run"));
  assert.ok(lemmaCandidates("used").includes("use"));
  assert.ok(lemmaCandidates("John’s").includes("john"));
});

test("訳は正解の先頭", () => {
  assert.equal(glossOf({ id: "x", target: "x", answers: ["深刻な", "厳しい"] }), "深刻な");
});

test("同梱の辞書（vocab-app から取り込んだ語彙）が読み込める", () => {
  const entries = JSON.parse(readFileSync(new URL("../data/vocab.json", import.meta.url)));
  assert.ok(entries.length > 1000);
  for (const e of entries) {
    assert.match(e.id, /^[a-z0-9-]+:[a-z0-9-]+$/);
    assert.ok(e.answers.length > 0, e.id);
  }
  const real = buildDictionary(entries);
  assert.equal(annotateLine("This is inevitable.", real).find((s) => s.entry)?.entry.id, "inevitable:adjective");
});

test("訳の補足の括弧書きは外す（外すと空なら残す）", () => {
  assert.equal(glossOf({ id: "a", target: "adhere", answers: ["（規則などを）守る"] }), "守る");
  assert.equal(glossOf({ id: "b", target: "b", answers: ["取る(手に)"] }), "取る");
  assert.equal(glossOf({ id: "c", target: "c", answers: ["（略）"] }), "（略）");
});

test("語形の戻し方：誤った語に化けない順番", () => {
  const first = (w, dict) => lemmaCandidates(w).find((c) => dict.includes(c));
  assert.equal(first("doing", ["doe", "do"]), "do");
  assert.equal(first("fired", ["fir", "fire"]), "fire");
  assert.equal(first("scared", ["scar", "scare"]), "scare");
  assert.equal(first("hoping", ["hop", "hope"]), "hope");
  assert.equal(first("putting", ["putt", "put"]), "put");
  assert.equal(first("stopped", ["stopp", "stop"]), "stop");
  assert.equal(first("wanted", ["want", "wante"]), "want");
  assert.equal(first("used", ["us", "use"]), "use");
  assert.equal(first("miles", ["mil", "mile"]), "mile");
  assert.equal(first("games", ["gam", "game"]), "game");
  assert.equal(first("boxes", ["boxe", "box"]), "box");
  assert.equal(first("goes", ["goe", "go"]), "go");
});

test("文の途中の大文字の語は、一般語の辞書では引かない（人名など）", () => {
  const d = buildDictionary([{ id: "frank:adjective", target: "frank", answers: ["率直な"] }], {
    jam: ["ジャム", 3782],
    then: ["それから", 100],
  });
  const ids = (line) => annotateLine(line, d).filter((s) => s.entry).map((s) => s.entry.id);
  assert.deepEqual(ids("I met James today"), []);
  assert.deepEqual(ids("James. Then we left"), ["ej:then"]); // 文頭は引く
  assert.deepEqual(ids("I met Frank"), ["frank:adjective"]); // vocab-app の語は引く
});

test("vocab-app の語にも一般語の頻度順位を持たせる（熟語は最もまれな語）", () => {
  const d = buildDictionary(
    [
      { id: "minute:noun", target: "minute", answers: ["分"] },
      { id: "take-in:phrasal-verb", target: "take in", answers: ["摂取する"] },
      { id: "x:noun", target: "zzzz", answers: ["?"] },
    ],
    { minute: ["分", 300], take: ["取る", 80], in: ["中に", 10] },
  );
  assert.equal(d.byId.get("minute:noun").rank, 300);
  assert.equal(d.byId.get("take-in:phrasal-verb").rank, 80);
  assert.equal(d.byId.get("x:noun").rank, undefined);
});

test("ss・ll で終わる元の形、短い -ied・-ies", () => {
  const first = (w, dict) => lemmaCandidates(w).find((c) => dict.includes(c));
  assert.equal(first("passed", ["pas", "pass"]), "pass");
  assert.equal(first("called", ["cal", "call"]), "call");
  assert.equal(first("rebelled", ["rebel"]), "rebel");
  assert.equal(first("tied", ["ti", "tie"]), "tie");
  assert.equal(first("dies", ["dy", "die"]), "die");
  assert.equal(first("studied", ["study"]), "study");
});

test("字幕に出た形のほうがよく出る語なら、その順位で易しさを判定する", () => {
  const d = buildDictionary([], { mile: ["マイル", 3105] }, { miles: 1500 });
  const [seg] = annotateLine("miles", d).filter((s) => s.entry);
  assert.equal(seg.entry.id, "ej:mile");
  assert.equal(seg.entry.rank, 1500);
  assert.equal(d.byId.get("ej:mile").rank, 3105); // 辞書の語そのものは変えない
});

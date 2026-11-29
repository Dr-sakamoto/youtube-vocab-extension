// 一般語の辞書 data/general.json を作る。字幕に出る、vocab-app の語彙に無い語に訳を付けるため。
//
//   - 訳：EJDict（パブリックドメイン CC0）https://github.com/kujirahand/EJDict
//   - 頻度順位：FrequencyWords 2018 en_50k（OpenSubtitles、内容は CC BY-SA 4.0）
//               https://github.com/hermitdave/FrequencyWords
//
// 出力は { 見出し: [訳, 頻度順位] }。頻度表に無い語の順位は 0（＝まれな語）。
// 頻度順位を含むので、data/general.json は CC BY-SA 4.0 で配布する（README の出典を参照）。
//
// 使い方: npm run import-dictionary
import { writeFile } from "node:fs/promises";
import { headwords, shortGloss } from "../src/lib/ejdict.ts";
import { lemmaCandidates } from "../src/lib/tokenize.ts";

/** 活用した形の順位を持つ範囲（易しい語の線をレベル判定で上げても足りるように広めに） */
const FORM_RANK_LIMIT = 15000;

const EJDICT = "https://raw.githubusercontent.com/kujirahand/EJDict/master/src";
const FREQ = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt";

async function text(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

const rank = new Map();
(await text(FREQ)).split("\n").forEach((line, i) => {
  const word = line.split(" ")[0];
  if (word && !rank.has(word)) rank.set(word, i + 1);
});

/**
 * 熟語（`a lot` など）の順位は、構成する語のうち最もまれな語の順位にする。
 * 熟語そのものは頻度表に無いので、まれな語扱い（0）にすると易しい熟語にまで訳が付く。
 */
function rankOf(head) {
  const words = head.split(" ");
  if (words.length === 1) return rank.get(head) ?? 0;
  const ranks = words.map((w) => rank.get(w) ?? 0);
  return ranks.includes(0) ? 0 : Math.max(...ranks);
}

const out = {};
for (const letter of "abcdefghijklmnopqrstuvwxyz") {
  for (const line of (await text(`${EJDICT}/${letter}.txt`)).split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const gloss = shortGloss(line.slice(tab + 1));
    if (!gloss) continue;
    for (const head of headwords(line.slice(0, tab))) {
      if (!(head in out)) out[head] = [gloss, rankOf(head)];
    }
  }
}

await writeFile("data/general.json", JSON.stringify(out) + "\n");
console.log(`${Object.keys(out).length} 語を data/general.json に書き出しました`);

// 活用した形の頻度順位（data/forms.json）。miles は mile（3105位）より易しい（1000位台）ので、
// 字幕に出た形がよく出る語なら、元の形の順位ではなくこちらで「易しい語」と判定する。
// 見出しとして辞書にある形は general.json の順位で足りるので、それ以外の形だけを持つ。
const forms = {};
for (const [word, r] of rank) {
  if (r > FORM_RANK_LIMIT) break;
  if (word in out || !/^[a-z]+$/.test(word)) continue;
  if (lemmaCandidates(word).slice(1).some((c) => c in out)) forms[word] = r;
}
await writeFile("data/forms.json", JSON.stringify(forms) + "\n");
console.log(`${Object.keys(forms).length} の活用形を data/forms.json に書き出しました`);

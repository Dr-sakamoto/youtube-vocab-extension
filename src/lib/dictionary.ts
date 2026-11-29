import { lemmaCandidates, tokenize } from "./tokenize";

/**
 * 辞書の1件。vocab-app の語彙（data/vocab.json）と、一般語（data/general.json、EJDict）の両方を表す。
 */
export interface VocabEntry {
  id: string;
  target: string;
  answers: string[];
  /** 一般語の辞書から来た語か（vocab-app の語彙には無い） */
  general?: boolean;
  /** 字幕での頻度順位（1 が最頻出）。頻度表に無いまれな語は 0。一般語だけが持つ */
  rank?: number;
}

/** data/general.json の形：{ 見出し: [訳, 頻度順位] } */
export type GeneralDictionary = Record<string, [string, number]>;

/** 一般語の ID。vocab-app の ID（`target:品詞`）と衝突しないよう接頭辞を付ける */
export function generalId(headword: string): string {
  return `ej:${headword}`;
}

export interface Dictionary {
  /** 小文字・空白1個に揃えた見出し → 語 */
  byKey: Map<string, VocabEntry>;
  /** ID → 語（視聴後テストで出題する語を引く） */
  byId: Map<string, VocabEntry>;
  /** 見出しの最大語数（句動詞など） */
  maxWords: number;
}

/** 照合結果の1区間。語に当たった区間は entry を持つ */
export interface Segment {
  text: string;
  entry?: VocabEntry;
}

function keyOf(target: string): string {
  return target.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();
}

/**
 * 見出しが重複する語（digest の名詞と動詞など）は先に出たほうを使う。
 * 品詞を文脈から決めるのは辞書照合ではできないので、ここでは割り切る。
 *
 * vocab-app の語彙を一般語より優先する（学習の対象で、訳も文脈に合わせて選ばれているため）。
 */
export function buildDictionary(entries: VocabEntry[], general: GeneralDictionary = {}): Dictionary {
  const byKey = new Map<string, VocabEntry>();
  const byId = new Map<string, VocabEntry>();
  let maxWords = 1;
  const add = (key: string, entry: VocabEntry) => {
    if (!key || byKey.has(key)) return;
    byKey.set(key, entry);
    byId.set(entry.id, entry);
    maxWords = Math.max(maxWords, key.split(" ").length);
  };
  for (const entry of entries) add(keyOf(entry.target), entry);
  for (const [headword, [gloss, rank]] of Object.entries(general)) {
    const key = keyOf(headword);
    add(key, { id: generalId(key), target: headword, answers: [gloss], general: true, rank });
  }
  return { byKey, byId, maxWords: Math.min(maxWords, 4) };
}

/**
 * 字幕1行を辞書と照合し、表示用の区間に分ける。
 *
 * 句動詞を単語より優先するため、各位置で長い見出しから順に試す
 * （`take in` が `take` に負けないように）。語形変化を戻すのは先頭の語だけ
 * （`taking in` → `take in`）。
 */
export function annotateLine(line: string, dict: Dictionary): Segment[] {
  const tokens = tokenize(line);
  const segments: Segment[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (!token.isWord) {
      pushText(segments, token.text);
      i++;
      continue;
    }
    const match = matchAt(tokens, i, dict);
    if (match) {
      const text = tokens
        .slice(i, match.end)
        .map((t) => t.text)
        .join("");
      segments.push({ text, entry: match.entry });
      i = match.end;
    } else {
      pushText(segments, token.text);
      i++;
    }
  }
  return segments;
}

function matchAt(
  tokens: ReturnType<typeof tokenize>,
  start: number,
  dict: Dictionary,
): { entry: VocabEntry; end: number } | null {
  // start から始まる単語の並び（間が空白だけのものに限る）
  const words: { text: string; end: number }[] = [];
  let j = start;
  while (j < tokens.length && words.length < dict.maxWords) {
    if (!tokens[j].isWord) break;
    words.push({ text: tokens[j].text.toLowerCase(), end: j + 1 });
    const gap = tokens[j + 1];
    if (!gap || gap.isWord || !/^\s+$/.test(gap.text)) break;
    j += 2;
  }

  const heads = lemmaCandidates(tokens[start].text);
  for (let n = words.length; n >= 1; n--) {
    const rest = words
      .slice(1, n)
      .map((w) => w.text)
      .join(" ");
    for (const head of heads) {
      const key = rest ? `${head} ${rest}` : head;
      const entry = dict.byKey.get(key);
      if (entry) return { entry, end: words[n - 1].end };
    }
  }
  return null;
}

function pushText(segments: Segment[], text: string) {
  const last = segments[segments.length - 1];
  if (last && !last.entry) last.text += text;
  else segments.push({ text });
}

/**
 * 字幕に添える訳。vocab-app の正解の先頭（最も代表的な訳）を使う。
 *
 * 字幕の上に一瞬で読める長さにするため、補足の括弧書き（「（規則などを）守る」の
 * 「（規則などを）」）は外す。外すと空になる訳はそのまま使う。
 */
export function glossOf(entry: VocabEntry): string {
  const first = entry.answers[0] ?? "";
  const short = first.replace(/[（(][^）)]*[）)]/g, "").trim();
  return short || first;
}

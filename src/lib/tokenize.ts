/**
 * 字幕1行を「単語」と「それ以外（空白・記号）」に分ける。
 * 表示は全トークンを順に並べ直すだけなので、元の文字列を失わない。
 */

export interface Token {
  text: string;
  isWord: boolean;
}

const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  for (const match of line.matchAll(WORD)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      tokens.push({ text: line.slice(cursor, index), isWord: false });
    }
    tokens.push({ text: match[0], isWord: true });
    cursor = index + match[0].length;
  }
  if (cursor < line.length) {
    tokens.push({ text: line.slice(cursor), isWord: false });
  }
  return tokens;
}

/**
 * 辞書を引くための見出し語の候補（先頭ほど優先）。
 *
 * 規則変化だけを機械的に戻す簡易版。不規則変化（took, went）は拾わないが、
 * 誤って別の語に化ける（sing → s）よりは引けないほうが害が小さいので、
 * 残る語幹が短すぎる戻し方はしない。
 */
export function lemmaCandidates(word: string): string[] {
  const w = word.toLowerCase().replace(/’/g, "'");
  const out: string[] = [w];
  const add = (candidate: string) => {
    if (candidate.length >= 3 && !out.includes(candidate)) out.push(candidate);
  };

  if (w.endsWith("'s")) add(w.slice(0, -2));
  if (w.endsWith("ies")) add(w.slice(0, -3) + "y");
  if (w.endsWith("es")) add(w.slice(0, -2));
  if (w.endsWith("s") && !w.endsWith("ss")) add(w.slice(0, -1));
  if (w.endsWith("ied")) add(w.slice(0, -3) + "y");
  if (w.endsWith("ed")) {
    const stem = w.slice(0, -2);
    add(stem);
    add(stem + "e");
    if (isDoubledConsonant(stem)) add(stem.slice(0, -1));
  }
  if (w.endsWith("ing")) {
    const stem = w.slice(0, -3);
    add(stem);
    add(stem + "e");
    if (isDoubledConsonant(stem)) add(stem.slice(0, -1));
  }
  return out;
}

function isDoubledConsonant(stem: string): boolean {
  const n = stem.length;
  return n >= 2 && stem[n - 1] === stem[n - 2] && !/[aeiou]/.test(stem[n - 1]);
}

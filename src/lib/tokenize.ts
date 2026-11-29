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
 * 規則変化だけを機械的に戻す簡易版。不規則変化（took, went）は拾わない。
 * 候補の順番が大事：辞書に両方ある形は先の候補が使われる。誤った形が先に来ると
 * doing → doe（雌鹿）、fired → fir（モミ）、putting → putt（パット）のように別の語になる。
 *   - 子音＋母音＋子音で終わる語幹は、e を足した形を先にする（fired → fire、hoping → hope）
 *   - 子音が重なった語幹は、1つ減らした形を先にする（putting → put、stopped → stop）。
 *     ただし ss・ll・ff・zz はそのままを先にする（passed → pass、called → call）
 *   - 母音で終わる語幹には e を足さない（doing → do）
 *   - -es は s・x・z・ch・sh・o の後だけ外す（boxes → box、games → game）
 */
export function lemmaCandidates(word: string): string[] {
  const w = word.toLowerCase().replace(/’/g, "'");
  const out: string[] = [w];
  const add = (candidate: string, minLength = 3) => {
    if (candidate.length >= minLength && !out.includes(candidate)) out.push(candidate);
  };

  if (w.endsWith("'s")) add(w.slice(0, -2));
  // ties・dies・lies → tie（studies → study と区別するため、語幹が短いときだけ）
  if (/^.{1,2}ies$/.test(w)) add(w.slice(0, -1));
  if (w.endsWith("ies")) add(w.slice(0, -3) + "y");
  if (/(s|x|z|ch|sh|o)es$/.test(w)) add(w.slice(0, -2), 2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("'s")) add(w.slice(0, -1));
  if (/^.{1,2}ied$/.test(w)) add(w.slice(0, -1)); // tied → tie
  if (w.endsWith("ied")) add(w.slice(0, -3) + "y");
  if (w.endsWith("ed")) addVerbStem(w.slice(0, -2), add);
  if (w.endsWith("ing")) addVerbStem(w.slice(0, -3), add);
  return out;
}

/** -ed・-ing を外した語幹から、元の形の候補を優先順に足す */
function addVerbStem(stem: string, add: (candidate: string, minLength?: number) => void) {
  if (stem.length < 2) return;
  if (isDoubledConsonant(stem)) {
    // ss・ll・ff・zz で終わる元の形は多い（passed → pass、called → call）ので、そのままを先に試す
    if (/(ss|ll|ff|zz)$/.test(stem)) add(stem);
    add(stem.slice(0, -1));
    add(stem);
    return;
  }
  if (/[aeiouy]$/.test(stem)) {
    add(stem, 2);
    return;
  }
  if (endsConsonantVowelConsonant(stem)) {
    add(stem + "e");
    add(stem);
  } else {
    add(stem);
    add(stem + "e");
  }
}

function isDoubledConsonant(stem: string): boolean {
  const n = stem.length;
  return n >= 2 && stem[n - 1] === stem[n - 2] && !/[aeiou]/.test(stem[n - 1]);
}

/** 子音＋母音＋子音で終わるか（2文字なら母音＋子音：us → use） */
function endsConsonantVowelConsonant(stem: string): boolean {
  const tail = stem.length === 2 ? "_" + stem : stem.slice(-3);
  return /^[^aeiou][aeiou][^aeiouwxy]$/.test(tail);
}

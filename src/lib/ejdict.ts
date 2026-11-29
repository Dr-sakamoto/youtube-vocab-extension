/**
 * EJDict（パブリックドメインの英和辞書、https://github.com/kujirahand/EJDict）の
 * 1行から、字幕の上に一瞬で読める短い訳を取り出す。
 *
 * 元の訳は「〈C〉《複数形で》(人や行動に影響を及ぼす)『状況』,『環境』,周囲の事情 / …」
 * のように詳しいので、最初の意味の、強調（『』）された語か先頭の語だけを使う。
 */

const JAPANESE = /[぀-ヿ㐀-鿿]/;
export const MAX_GLOSS_LENGTH = 12;

export function shortGloss(meaning: string): string | null {
  const first = meaning.split(" / ")[0];
  const emphasized = /『([^』]+)』/.exec(first)?.[1];
  const base = (emphasized ?? first)
    .replace(/〈[^〉]*〉|《[^》]*》|\{[^}]*\}|［[^］]*］|\[[^\]]*\]/g, "")
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[『』]/g, "");
  const candidate = base
    .split(/[,;，；、]/)
    .map((s) => s.trim())
    .find((s) => s.length > 0);
  if (!candidate || !JAPANESE.test(candidate) || candidate.startsWith("=")) return null;
  return candidate.length > MAX_GLOSS_LENGTH ? candidate.slice(0, MAX_GLOSS_LENGTH) + "…" : candidate;
}

/** 見出し（カンマ区切りの異表記を含む）を、照合に使える小文字の見出しに分ける */
export function headwords(field: string): string[] {
  return field
    .split(",")
    .map((h) => h.trim())
    // 固有名詞（大文字始まり）や記号を含む見出しは字幕の照合に使わない。
    // 短縮形（don't・you're）も除く：頻度表では don と t に分かれて数えられており
    // 順位が引けず、まれな語として訳が付いてしまう（実際はごく易しい語）
    .filter((h) => /^[a-z][a-z -]*[a-z]$/.test(h));
}

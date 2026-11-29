/**
 * 視聴後テストの採点（端末内だけで完結する簡易版）。
 *
 * 正規化は vocab-app の normalizeAnswer（lib/answerNormalization.ts）と同じ。
 * vocab-app はここで決まらない回答を AI 判定に回すが、YouTube のページからは
 * vocab-app のサーバーを呼べないため、代わりに次の2つだけ緩める：
 *   - 先頭の助詞（「を摂取する」と「摂取する」）と末尾の「こと」は無視する
 *   - 2文字以上の回答が正解に含まれる／正解を含むなら正解（「状況」と「周囲の状況」）
 * AI 判定は vocab-app 側に API ができたら差し込む（docs/ARCHITECTURE.md）。
 */

export type GradeStatus = "exact" | "close" | "wrong" | "blank";

export interface GradeResult {
  status: GradeStatus;
  correct: boolean;
}

function kanaToHiragana(value: string): string {
  return value.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** vocab-app の normalizeAnswer と同じ */
export function normalizeAnswer(value: string): string {
  const base = kanaToHiragana(String(value ?? ""))
    .normalize("NFKC")
    .replace(/[~～〜∼]/g, "〜")
    .replace(/[‐-‒–—―ーｰ]/g, "ー");
  const stripped = base.replace(/\([^()]*\)/g, "");
  return (stripped.trim() ? stripped : base)
    .replace(/[、。，．・･!！?？"'“”‘’`´()[\]{}<>＜＞「」『』【】]/g, "")
    .trim()
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** 採点の比較用にさらに緩める：先頭の助詞と末尾の「こと」を外す */
function loosen(value: string): string {
  const out = value.replace(/^[をにがでとへは]/, "").replace(/こと$/, "");
  return out || value;
}

export function gradeAnswer(input: string, answers: readonly string[]): GradeResult {
  const user = normalizeAnswer(input);
  if (!user) return { status: "blank", correct: false };
  const normalized = answers.map(normalizeAnswer).filter(Boolean);
  if (normalized.includes(user)) return { status: "exact", correct: true };

  const u = loosen(user);
  for (const answer of normalized.map(loosen)) {
    if (u === answer) return { status: "close", correct: true };
    if (u.length >= 2 && answer.length >= 2 && (answer.includes(u) || u.includes(answer))) {
      return { status: "close", correct: true };
    }
  }
  return { status: "wrong", correct: false };
}

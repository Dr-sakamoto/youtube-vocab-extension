/**
 * 視聴後テストの4択の選択肢づくり。
 *
 * 紛らわしい誤答を作るため、正解の訳と「同じ種類の訳」（動詞らしい・形容詞らしい・名詞らしい）
 * から選ぶ。種類が違うと「〜する」で終わるのは1つだけ、のように形で答えが分かってしまう。
 * 正解と同じ・含む含まれる訳は誤答にしない（どちらも正解に見えてしまうため）。
 */
import { normalizeAnswer } from "./grade";

export type GlossKind = "verb" | "adjective" | "noun";

/** 訳の語尾から、動詞らしい・形容詞らしい・名詞らしいを見分ける（おおまかでよい） */
export function glossKind(gloss: string): GlossKind {
  const g = gloss.trim();
  if (/(な|い|の|的な|らしい|そうな)$/.test(g)) return "adjective";
  if (/(る|う|く|ぐ|す|つ|ぬ|ぶ|む|した|させる|られる)$/.test(g)) return "verb";
  return "noun";
}

export interface Choices {
  options: string[];
  correctIndex: number;
}

export const CHOICE_COUNT = 4;

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function overlaps(a: string, b: string): boolean {
  const x = normalizeAnswer(a);
  const y = normalizeAnswer(b);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}

/**
 * 正解1つと誤答3つを並べる。誤答は同じ種類の訳を優先し、足りなければ他の種類から補う。
 * accepted は正解として扱う訳（誤答に紛れ込ませない）。
 */
export function buildChoices(
  correct: string,
  accepted: readonly string[],
  pool: readonly string[],
  random: () => number = Math.random,
): Choices {
  const kind = glossKind(correct);
  const avoid = [correct, ...accepted];
  const distractors: string[] = [];
  const pick = (candidates: readonly string[]) => {
    for (const c of shuffle([...candidates], random)) {
      if (distractors.length >= CHOICE_COUNT - 1) return;
      if (avoid.some((a) => overlaps(a, c)) || distractors.some((d) => overlaps(d, c))) continue;
      distractors.push(c);
    }
  };
  pick(pool.filter((p) => glossKind(p) === kind));
  pick(pool);
  const options = shuffle([correct, ...distractors], random);
  return { options, correctIndex: options.indexOf(correct) };
}

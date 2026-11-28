import type { Encounters } from "./encounters";
import { isDueForReview, isRetained, isWeak, type WordStats } from "./mastery";

/**
 * 視聴後テスト（8問）の出題選び。
 *
 * - 5〜6問：今回の動画に出た語（まだ定着していない語を、出た回数の多い順に）
 * - 2〜3問：単語帳全体からの復習（苦手 → 忘れかけ → 過去の動画に出た語）
 *
 * 復習の候補が3つ以上あれば 5+3、足りなければ 6+2。どちらかが足りないときは
 * もう一方で埋め、8問に届かなければ出せる分だけ返す（水増しはしない）。
 */

export type QuizReason = "video" | "weak" | "due" | "past-video";

export interface QuizItem {
  wordId: string;
  reason: QuizReason;
}

export interface QuizPlanInput {
  /** 今回の動画で出会った語と回数 */
  videoWords: Record<string, number>;
  videoId: string;
  stats: WordStats;
  encounters: Encounters;
  now: number;
  size?: number;
  /** 同順位の並びを崩すための乱数（テストでは固定する） */
  random?: () => number;
}

export const QUIZ_SIZE = 8;

export function planQuiz(input: QuizPlanInput): QuizItem[] {
  const size = input.size ?? QUIZ_SIZE;
  const random = input.random ?? Math.random;
  const { stats, encounters, now, videoId } = input;

  const videoIds = Object.keys(input.videoWords);
  const videoSet = new Set(videoIds);
  const videoPool = shuffle(videoIds, random)
    .filter((id) => !isRetained(stats[id]))
    .sort((a, b) => input.videoWords[b] - input.videoWords[a]);

  const review: QuizItem[] = [];
  const seen = new Set<string>(videoSet);
  const take = (ids: string[], reason: QuizReason) => {
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      review.push({ wordId: id, reason });
    }
  };
  const statIds = shuffle(Object.keys(stats), random);
  take(
    statIds
      .filter((id) => isWeak(stats[id]))
      .sort((a, b) => weakness(stats, b) - weakness(stats, a)),
    "weak",
  );
  take(
    statIds
      .filter((id) => isDueForReview(stats[id], now) && !answeredRecently(stats, id, now))
      .sort((a, b) => (stats[a].lastAnswered ?? 0) - (stats[b].lastAnswered ?? 0)),
    "due",
  );
  take(
    shuffle(Object.keys(encounters), random)
      .filter((id) => encounters[id].videoIds.some((v) => v !== videoId))
      .filter((id) => !isRetained(stats[id]))
      .sort((a, b) => encounters[b].count - encounters[a].count),
    "past-video",
  );

  const reviewCount = review.length >= 3 ? 3 : Math.min(2, review.length);
  let videoCount = Math.min(videoPool.length, size - reviewCount);
  const reviewTaken = Math.min(review.length, size - videoCount);
  videoCount = Math.min(videoPool.length, size - reviewTaken);

  return [
    ...videoPool.slice(0, videoCount).map((wordId) => ({ wordId, reason: "video" as const })),
    ...review.slice(0, reviewTaken),
  ];
}

function weakness(stats: WordStats, id: string): number {
  const s = stats[id];
  return s.wrong * 2 - s.correct;
}

/**
 * 直前（1時間以内）に解いたばかりの語。間違えて連続正解が 0 の語は
 * 復習間隔も 0 日なので、これを除かないと解いた直後にまた出てしまう。
 */
function answeredRecently(stats: WordStats, id: string, now: number): boolean {
  const last = stats[id].lastAnswered ?? 0;
  return now - last < 60 * 60 * 1000;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

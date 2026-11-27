/**
 * 習得度。vocab-app の WordStat と同じ形・同じ判定を使う。
 *
 * 「定着」の基準は vocab-app の isRetained（lib/retention.ts）と揃えている：
 *   1. 正解が2回以上（まぐれ除け）
 *   2. 誤答1回につき正解2回以上（苦手からの回復）
 * 字幕で訳を消す語と、アプリのリングで定着に数える語がズレないようにするため。
 */

export interface WordStat {
  correct: number;
  wrong: number;
  /** 直近に解答した時刻（epoch ミリ秒） */
  lastAnswered?: number;
  /** 直近で連続して正解した回数。誤答で 0 に戻る */
  correctStreak?: number;
}

export type WordStats = Record<string, WordStat>;

const RETAINED_MIN_CORRECT = 2;
const RECOVERY_CORRECT_PER_WRONG = 2;

/** vocab-app の復習間隔（lib/reviewSchedule.ts の REVIEW_INTERVAL_DAYS） */
export const REVIEW_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export function hasRecoveredFromMistakes(stat: WordStat | undefined): boolean {
  const correct = stat?.correct ?? 0;
  const wrong = stat?.wrong ?? 0;
  if (wrong === 0) return true;
  return correct >= wrong * RECOVERY_CORRECT_PER_WRONG;
}

export function isRetained(stat: WordStat | undefined): boolean {
  if ((stat?.correct ?? 0) < RETAINED_MIN_CORRECT) return false;
  return hasRecoveredFromMistakes(stat);
}

/** 字幕に訳を添えるか。定着した語は英語のまま見せる */
export function shouldGloss(stat: WordStat | undefined): boolean {
  return !isRetained(stat);
}

/** 苦手な語（間違えた分を正解で取り返せていない） */
export function isWeak(stat: WordStat | undefined): boolean {
  return (stat?.wrong ?? 0) > 0 && !hasRecoveredFromMistakes(stat);
}

/**
 * 忘れかけている語：一度は解いていて、復習の期日を過ぎている。
 * 間隔は vocab-app と同じ段（連続正解数で伸びる）。
 */
export function isDueForReview(stat: WordStat | undefined, now: number): boolean {
  if (!stat?.lastAnswered) return false;
  const streak = Math.max(0, Math.floor(stat.correctStreak ?? 0));
  const step = Math.min(streak, REVIEW_INTERVAL_DAYS.length - 1);
  return now - stat.lastAnswered >= REVIEW_INTERVAL_DAYS[step] * DAY_MS;
}

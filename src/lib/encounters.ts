/**
 * 視聴中に字幕で出会った語の記録（単語帳の自動構築の元データ）。
 * 習得度（WordStat）とは分けて持つ。出会っただけでは覚えたことにならないので、
 * 字幕の訳を消す判断には使わず、出題の候補選びにだけ使う。
 */

export interface Encounter {
  /** 字幕で表示された回数（同じ行の再表示は数えない） */
  count: number;
  lastSeen: number;
  /** 出会った動画（新しい順、最大 MAX_VIDEOS 件） */
  videoIds: string[];
}

export type Encounters = Record<string, Encounter>;

export const MAX_VIDEOS = 20;

export function recordEncounter(
  encounters: Encounters,
  wordId: string,
  videoId: string,
  now: number,
): Encounters {
  const prev = encounters[wordId];
  const videoIds = [videoId, ...(prev?.videoIds ?? []).filter((v) => v !== videoId)];
  return {
    ...encounters,
    [wordId]: {
      count: (prev?.count ?? 0) + 1,
      lastSeen: now,
      videoIds: videoIds.slice(0, MAX_VIDEOS),
    },
  };
}

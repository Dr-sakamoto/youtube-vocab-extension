/**
 * 自動でオンにする英語字幕トラックの選び方。
 *
 * 入力はプレイヤーの字幕トラック一覧（playerResponse の captionTracks、
 * またはプレイヤーの tracklist）。どちらも languageCode と kind を持つ。
 */

export interface CaptionTrack {
  languageCode?: string;
  /** 自動生成字幕は "asr"。人が付けた字幕は空か未定義 */
  kind?: string;
}

function englishRank(code: string | undefined): number {
  if (!code) return -1;
  if (/^en$/i.test(code)) return 0;
  if (/^en-/i.test(code)) return 1;
  return -1;
}

/**
 * 英語字幕を1つ選ぶ。無ければ null（何もしない）。
 *
 * 人が付けた字幕を自動生成字幕より優先する（句読点があり誤認識が無いので、
 * 辞書照合の精度が高い）。同じ種類の中では `en` を `en-GB` などより優先する。
 */
export function pickEnglishTrack<T extends CaptionTrack>(tracks: readonly T[]): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const track of tracks) {
    const rank = englishRank(track.languageCode);
    if (rank < 0) continue;
    const score = (track.kind === "asr" ? 10 : 0) + rank;
    if (score < bestScore) {
      best = track;
      bestScore = score;
    }
  }
  return best;
}

/**
 * この動画で自動オンを試みるか。
 *
 * - 1つの動画につき1回だけ（オンにしたあと利用者が消したら、その動画では二度と点けない）
 * - 利用者がすでに字幕をオンにしていれば触らない（日本語字幕を選んでいる人の選択を上書きしない）
 */
export function shouldAutoEnable(options: {
  videoId: string | null;
  handledVideoIds: ReadonlySet<string>;
  captionsAlreadyOn: boolean;
}): boolean {
  if (!options.videoId) return false;
  if (options.handledVideoIds.has(options.videoId)) return false;
  return !options.captionsAlreadyOn;
}

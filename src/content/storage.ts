/**
 * chrome.storage.local への薄い入出力。
 *
 * 今は端末内にだけ保存する。習得度（wordStats）は vocab-app の Supabase
 * word_stats と同じキー・同じ形にしてあるので、ログイン連携を入れたら
 * そこから読み込むだけで字幕に反映できる（docs/ARCHITECTURE.md）。
 */
import type { Encounters } from "../lib/encounters";
import type { WordStats } from "../lib/mastery";

export interface WatchSession {
  videoId: string;
  endedAt: number;
  /** この動画で出会った語と回数（視聴後テストの出題元） */
  words: Record<string, number>;
}

interface StoredState {
  wordStats: WordStats;
  encounters: Encounters;
  /** 視聴後テスト待ちの動画（新しい順、最大10件） */
  pendingSessions: WatchSession[];
}

const DEFAULTS: StoredState = { wordStats: {}, encounters: {}, pendingSessions: [] };

export async function loadState(): Promise<StoredState> {
  const raw = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...(raw as Partial<StoredState>) };
}

export async function saveEncounters(encounters: Encounters): Promise<void> {
  await chrome.storage.local.set({ encounters });
}

export async function pushPendingSession(session: WatchSession): Promise<void> {
  const { pendingSessions } = await loadState();
  const next = [session, ...pendingSessions.filter((s) => s.videoId !== session.videoId)];
  await chrome.storage.local.set({ pendingSessions: next.slice(0, 10) });
}

export function onWordStatsChanged(listener: (stats: WordStats) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.wordStats) {
      listener((changes.wordStats.newValue as WordStats | undefined) ?? {});
    }
  });
}

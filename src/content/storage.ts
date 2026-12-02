/**
 * 保存データの薄い入出力。保存先は backend（Chrome 拡張機能なら chrome.storage.local、
 * Tampermonkey 版なら localStorage）。
 *
 * 今は端末内にだけ保存する。習得度（wordStats）は vocab-app の Supabase
 * word_stats と同じキー・同じ形にしてあるので、ログイン連携を入れたら
 * そこから読み込むだけで字幕に反映できる（docs/ARCHITECTURE.md）。
 */
import type { Encounters } from "../lib/encounters";
import { upsertGlossCache, type CachedGloss, type GlossCache } from "../lib/glossCache";
import type { WordStats } from "../lib/mastery";
import { backend } from "./backend/chrome";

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
  const raw = await backend.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...(raw as Partial<StoredState>) };
}

export async function saveEncounters(encounters: Encounters): Promise<void> {
  await backend.set({ encounters });
}

export async function pushPendingSession(session: WatchSession): Promise<void> {
  const { pendingSessions } = await loadState();
  const next = [session, ...pendingSessions.filter((s) => s.videoId !== session.videoId)];
  await backend.set({ pendingSessions: next.slice(0, 10) });
}

export async function saveWordStats(wordStats: WordStats): Promise<void> {
  await backend.set({ wordStats });
}

export async function removePendingSession(videoId: string): Promise<void> {
  const { pendingSessions } = await loadState();
  await backend.set({ pendingSessions: pendingSessions.filter((s) => s.videoId !== videoId) });
}

export function onWordStatsChanged(listener: (stats: WordStats) => void): void {
  backend.onChanged("wordStats", (value) => listener((value as WordStats | undefined) ?? {}));
}

/** 保存してある AI の文脈訳（1トラックぶん）。無ければ空 */
export async function loadGlossCache(key: string): Promise<Record<string, CachedGloss>> {
  const raw = await backend.get(["glossCache"]);
  const cache = (raw.glossCache as GlossCache | undefined) ?? {};
  return cache[key]?.g ?? {};
}

export async function saveGlossCache(key: string, glosses: Record<string, CachedGloss>): Promise<void> {
  const raw = await backend.get(["glossCache"]);
  const cache = (raw.glossCache as GlossCache | undefined) ?? {};
  await backend.set({ glossCache: upsertGlossCache(cache, key, glosses, Date.now()) });
}

/** 端末間の同期の設定（src/lib/sync.ts）。コードが無ければ同期しない */
export interface SyncSettings {
  code: string | null;
  /** 最後に同期できた時刻（epoch ミリ秒） */
  syncedAt: number | null;
}

export async function loadSyncSettings(): Promise<SyncSettings> {
  const raw = (await backend.get(["syncSettings"])).syncSettings as Partial<SyncSettings> | undefined;
  return { code: raw?.code ?? null, syncedAt: raw?.syncedAt ?? null };
}

export async function saveSyncSettings(settings: SyncSettings): Promise<void> {
  await backend.set({ syncSettings: settings });
}

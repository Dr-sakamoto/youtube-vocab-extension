/**
 * 端末間の同期の実行（src/lib/sync.ts）。
 *
 * 同期するのは、ページを開いたとき・視聴後テストを閉じたとき・同期の画面で押したときだけ。
 * 再生中には通信しない。失敗しても手元の記録のまま続ける（視聴もテストも止めない）。
 */
import { postJson } from "../lib/api";
import { log } from "../lib/log";
import type { WordStats } from "../lib/mastery";
import { mergeWordStats, sameWordStats } from "../lib/sync";
import { loadSyncSettings, saveSyncSettings, type SyncSettings } from "./storage";

const SYNC_TIMEOUT_MS = 15_000;

interface SyncHooks {
  getStats(): WordStats;
  /** 合わせた結果で手元の記録を置き換える（保存と字幕への反映は呼び出し側） */
  setStats(next: WordStats): void;
}

let hooks: SyncHooks | null = null;
let settings: SyncSettings = { code: null, syncedAt: null };
let running: Promise<boolean> | null = null;

/**
 * 保存してある設定を読み、コードがあれば同期する。
 * codeFromLink は URL（#yve-sync=…）で渡されたコード。あればそれに切り替える。
 */
export async function initSync(syncHooks: SyncHooks, codeFromLink: string | null): Promise<void> {
  hooks = syncHooks;
  settings = await loadSyncSettings();
  if (codeFromLink && codeFromLink !== settings.code) {
    settings = { code: codeFromLink, syncedAt: null };
    await saveSyncSettings(settings);
    log("リンクから同期コードを受け取りました");
  }
  if (settings.code) void syncNow();
}

export function currentSyncSettings(): SyncSettings {
  return settings;
}

export async function setSyncCode(code: string | null): Promise<void> {
  settings = { code, syncedAt: null };
  await saveSyncSettings(settings);
}

/** 今すぐ同期する。同期できたら true。コードが無い・失敗したら false */
export function syncNow(): Promise<boolean> {
  if (running) return running;
  const code = settings.code;
  if (!code || !hooks) return Promise.resolve(false);
  const h = hooks;
  running = (async () => {
    const res = await postJson<{ wordStats: WordStats | null }>(
      "/api/sync",
      { code, wordStats: h.getStats() },
      SYNC_TIMEOUT_MS,
    );
    // 待っている間にコードを変えた・やめたなら、前のコードの結果は使わない
    if (!res?.wordStats || settings.code !== code) return false;
    // 待っている間に答えた分も残るよう、送った時点ではなく今の記録と合わせる
    const current = h.getStats();
    const merged = mergeWordStats(current, res.wordStats);
    if (!sameWordStats(current, merged)) h.setStats(merged);
    settings = { code, syncedAt: Date.now() };
    await saveSyncSettings(settings);
    return true;
  })().finally(() => {
    running = null;
  });
  return running;
}

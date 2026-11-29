/**
 * vocab-app のサーバー API（AI 採点・文脈訳）の呼び出し。
 *
 * AI のキーは拡張機能に置かず、vocab-app のサーバーが持つ（CLAUDE.md）。
 * 通信の失敗・タイムアウト・不正な応答はすべて null にし、呼び出し側は
 * 端末内の判定や辞書の訳のまま続ける（視聴もテストも止めない）。
 */
import { log } from "./log";

export const API_BASE = "https://vocab-app-orcin-nine.vercel.app";

const reported = new Set<string>();

export async function postJson<T>(path: string, body: unknown, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      credentials: "omit",
    });
    if (!res.ok) {
      reportOnce(path, { status: res.status });
      return null;
    }
    return (await res.json()) as T;
  } catch (error) {
    // YouTube のページの制限（CSP）で止められた場合もここに来る
    reportOnce(path, { error: String(error) });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 失敗は API ごとに1回だけ記録する（毎回出すとコンソールが埋まる） */
function reportOnce(path: string, detail: Record<string, unknown>) {
  if (reported.has(path)) return;
  reported.add(path);
  log(`サーバー API（${path}）を使えませんでした。端末内の処理で続けます`, detail);
}

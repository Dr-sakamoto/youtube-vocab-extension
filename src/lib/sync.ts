/**
 * 端末間の同期（PC の Chrome と iPhone の Safari など）。
 *
 * ログインの代わりに「同期コード」を合言葉にして、vocab-app のサーバー（/api/sync）を
 * 置き場にする。同じコードを入れた端末どうしで習得記録（wordStats）を共有する。
 * 送るのは語のIDと正誤の回数だけ（字幕は送らない）。
 *
 * 合わせ方は vocab-app の lib/extensionSync.ts と同じ。片方だけ変えない。
 */
import type { WordStat, WordStats } from "./mastery";

/** Crockford base32（I・L・O・U を使わない） */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 20;
const CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{20}$/;

/** 同期コードを受け渡す URL の印（#yve-sync=コード） */
export const SYNC_HASH_KEY = "yve-sync";

/** 新しい同期コード（20文字・約100ビット）。random は 0〜255 のバイト列を返す */
export function generateSyncCode(random: (length: number) => Uint8Array): string {
  const bytes = random(CODE_LENGTH);
  // 256 は 32 で割り切れるので、下位5ビットを使っても偏らない
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
}

/**
 * 入力されたコードを正規の形に揃える。ハイフン・空白は無視し、小文字は大文字に、
 * 読み違えやすい O→0、I・L→1 に直す。形が合わなければ null。
 */
export function normalizeSyncCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return CODE_PATTERN.test(code) ? code : null;
}

/** 見せるときは4文字ずつ区切る（ABCD-EFGH-…） */
export function formatSyncCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

/** URL の #yve-sync=コード からコードを読む。無い・形が合わなければ null */
export function readSyncCodeFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  return normalizeSyncCode(params.get(SYNC_HASH_KEY));
}

/** 別の端末（iPhone など）で開くとコードが入るリンク */
export function syncLink(code: string): string {
  return `https://m.youtube.com/#${SYNC_HASH_KEY}=${formatSyncCode(code)}`;
}

/**
 * 同じ語の記録が2つあるとき、どちらを残すか。最後に解答したのが新しいほうを残す。
 * 同じ時刻（どちらも未記録を含む）なら、解答数の多いほう → 正解の多いほう → 連続正解の
 * 多いほう。どの端末で合わせても同じ結果になるよう、順番に依らない決め方にしてある。
 */
function newerStat(a: WordStat, b: WordStat): WordStat {
  const keys = [
    (s: WordStat) => s.lastAnswered ?? -1,
    (s: WordStat) => s.correct + s.wrong,
    (s: WordStat) => s.correct,
    (s: WordStat) => s.correctStreak ?? -1,
  ];
  for (const key of keys) {
    const diff = key(a) - key(b);
    if (diff !== 0) return diff > 0 ? a : b;
  }
  return a;
}

/** 2つの wordStats を語ごとに合わせる（vocab-app の mergeWordStats と同じ） */
export function mergeWordStats(a: WordStats, b: WordStats): WordStats {
  const out: WordStats = { ...a };
  for (const [key, stat] of Object.entries(b)) {
    const mine = out[key];
    out[key] = mine ? newerStat(mine, stat) : stat;
  }
  return out;
}

/** 合わせた結果が手元と同じか（同じなら保存し直さない） */
export function sameWordStats(a: WordStats, b: WordStats): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => {
    const x = a[key];
    const y = b[key];
    return (
      y !== undefined &&
      x.correct === y.correct &&
      x.wrong === y.wrong &&
      x.lastAnswered === y.lastAnswered &&
      x.correctStreak === y.correctStreak
    );
  });
}

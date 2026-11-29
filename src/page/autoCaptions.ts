/**
 * 英語字幕（CC）の自動オン。ページ側（MAIN world）で動く。
 *
 * 動画を開くたびに、英語字幕があって字幕がオフなら、英語字幕をオンにする。
 * 字幕をオンにするとプレイヤーが字幕を読み込み、それを hook.ts が受け取る。
 * 自分では通信しない（プレイヤーに「この字幕を表示して」と頼むだけ）。
 *
 * 使うのはプレイヤー要素（#movie_player）が持つ関数。公式に文書化された API では
 * ないので、どれか1つでも無ければ何もしない（利用者が自分で CC を押せば従来どおり動く）。
 */
import { pickEnglishTrack, shouldAutoEnable, type CaptionTrack } from "../lib/captionTracks";
import { log } from "../lib/log";

interface Player extends HTMLElement {
  getPlayerResponse?: () => {
    videoDetails?: { videoId?: string };
    captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
  };
  loadModule?: (name: string) => void;
  getOption?: (module: string, option: string, params?: unknown) => unknown;
  setOption?: (module: string, option: string, value: unknown) => void;
}

/** プレイヤーが新しい動画の情報を持つまで待つ上限 */
const READY_TIMEOUT_MS = 10_000;
/** 字幕モジュールがトラック一覧を返すまで待つ上限 */
const TRACKLIST_TIMEOUT_MS = 3_000;
const POLL_MS = 250;

const handledVideoIds = new Set<string>();
/** 新しい試行が始まったら古い試行を打ち切るための世代番号 */
let generation = 0;

function currentVideoId(): string | null {
  return new URLSearchParams(location.search).get("v");
}

function player(): Player | null {
  return document.getElementById("movie_player") as Player | null;
}

function captionsOn(): boolean {
  return document.querySelector(".ytp-subtitles-button")?.getAttribute("aria-pressed") === "true";
}

async function waitFor<T>(
  read: () => T | null,
  timeoutMs: number,
  aborted: () => boolean,
): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (aborted()) return null;
    const value = read();
    if (value !== null) return value;
    if (Date.now() >= deadline) return null;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

async function tryEnable(): Promise<void> {
  const videoId = currentVideoId();
  if (!videoId || handledVideoIds.has(videoId)) return;
  const gen = ++generation;
  // 別の動画へ移った・新しい試行が始まったら打ち切る
  const stale = () => gen !== generation || currentVideoId() !== videoId;
  try {
    // プレイヤーがこの動画の情報を読み終えるまで待つ（SPA 遷移直後は前の動画のまま）
    const p = await waitFor(() => {
      const el = player();
      return el?.getPlayerResponse?.()?.videoDetails?.videoId === videoId ? el : null;
    }, READY_TIMEOUT_MS, stale);
    if (!p || stale()) {
      if (!p) log("プレイヤーの準備を確認できませんでした（字幕の自動オンは省略）");
      return;
    }

    if (!shouldAutoEnable({ videoId, handledVideoIds, captionsAlreadyOn: captionsOn() })) {
      handledVideoIds.add(videoId);
      log("字幕はすでにオンなので、そのままにします");
      return;
    }
    handledVideoIds.add(videoId);

    const tracks =
      p.getPlayerResponse?.()?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    if (!pickEnglishTrack(tracks)) {
      log("この動画には英語字幕がありません", { tracks: tracks.map((t) => t.languageCode) });
      return;
    }
    if (!p.loadModule || !p.getOption || !p.setOption) {
      log("プレイヤーの関数が見つかりません（字幕の自動オンは省略）");
      return;
    }

    p.loadModule("captions");
    const tracklist = await waitFor(() => {
      const list = p.getOption?.("captions", "tracklist", { includeAsr: true });
      return Array.isArray(list) && list.length > 0 ? (list as CaptionTrack[]) : null;
    }, TRACKLIST_TIMEOUT_MS, stale);
    if (!tracklist || stale()) return;

    const track = pickEnglishTrack(tracklist);
    if (track) {
      p.setOption("captions", "track", track);
      log("英語字幕を自動でオンにしました", { lang: track.languageCode, kind: track.kind });
    }
  } catch {
    // プレイヤー側の変更で失敗しても視聴は邪魔しない
  }
}

function schedule() {
  void tryEnable();
}

// 最初の読み込みと、YouTube 内の画面遷移（ページを読み直さない）の両方で試す
document.addEventListener("yt-navigate-finish", schedule);
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", schedule, { once: true });
} else {
  schedule();
}

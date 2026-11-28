/**
 * コンテンツスクリプト（拡張機能側）。
 *
 * 1. ページ側フックから英語字幕を受け取る
 * 2. 再生位置に合わせて、未定着の語にだけ訳を添えた字幕を出す
 * 3. 表示した語を「出会った語」として記録する（単語帳の自動構築）
 * 4. 動画を見終えたら、視聴後テスト待ちとして保存する
 *
 * 字幕を受け取れない・解析できないときは何もしない（YouTube 標準の字幕のまま）。
 */
import vocab from "../../data/vocab.json";
import {
  findCueIndex,
  isEnglishTrack,
  parseJson3,
  readTrackInfo,
  type Cue,
} from "../lib/captions";
import { annotateLine, buildDictionary, type Segment, type VocabEntry } from "../lib/dictionary";
import { recordEncounter, type Encounters } from "../lib/encounters";
import { shouldGloss, type WordStats } from "../lib/mastery";
import { isCaptionsMessage } from "../lib/messages";
import { ensureOverlay, removeOverlay, renderLine } from "./overlay";
import {
  loadState,
  onWordStatsChanged,
  pushPendingSession,
  saveEncounters,
} from "./storage";

/** 途中で離れた動画も、これだけ語に出会っていれば視聴後テストの対象にする */
const MIN_WORDS_FOR_SESSION = 5;
const SAVE_INTERVAL_MS = 10_000;

const dictionary = buildDictionary(vocab as VocabEntry[]);

let stats: WordStats = {};
let encounters: Encounters = {};
let encountersDirty = false;

interface Track {
  videoId: string;
  cues: Cue[];
  segments: (Segment[] | undefined)[];
  shownCues: Set<number>;
  words: Record<string, number>;
}

let track: Track | null = null;
let renderedIndex = -2;
let frame = 0;

function currentVideoId(): string | null {
  return new URLSearchParams(location.search).get("v");
}

function player(): HTMLElement | null {
  return document.getElementById("movie_player");
}

function video(): HTMLVideoElement | null {
  return player()?.querySelector("video") ?? null;
}

/** YouTube 側で字幕（CC）がオンになっているか */
function captionsOn(): boolean {
  const button = document.querySelector(".ytp-subtitles-button");
  return button?.getAttribute("aria-pressed") === "true";
}

function segmentsAt(index: number): Segment[] {
  if (!track) return [];
  let segs = track.segments[index];
  if (!segs) {
    segs = annotateLine(track.cues[index].text, dictionary);
    track.segments[index] = segs;
  }
  return segs;
}

function noteEncounters(index: number, segs: Segment[]) {
  if (!track || track.shownCues.has(index)) return;
  track.shownCues.add(index);
  const now = Date.now();
  for (const seg of segs) {
    if (!seg.entry) continue;
    const id = seg.entry.id;
    track.words[id] = (track.words[id] ?? 0) + 1;
    encounters = recordEncounter(encounters, id, track.videoId, now);
    encountersDirty = true;
  }
}

function tick() {
  frame = 0;
  const p = player();
  const v = video();
  if (!track || !p || !v) return;
  const root = ensureOverlay(p);
  const index = captionsOn() ? findCueIndex(track.cues, v.currentTime * 1000) : -1;
  if (index !== renderedIndex) {
    renderedIndex = index;
    if (index < 0) {
      renderLine(root, null, () => false);
    } else {
      const segs = segmentsAt(index);
      renderLine(root, segs, (id) => shouldGloss(stats[id]));
      noteEncounters(index, segs);
    }
  }
  if (!v.paused) frame = requestAnimationFrame(tick);
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function rerender() {
  renderedIndex = -2;
  schedule();
}

async function flushEncounters() {
  if (!encountersDirty) return;
  encountersDirty = false;
  await saveEncounters(encounters);
}

async function finishTrack(reason: "ended" | "left") {
  const t = track;
  if (!t) return;
  const wordCount = Object.keys(t.words).length;
  if (reason === "ended" ? wordCount > 0 : wordCount >= MIN_WORDS_FOR_SESSION) {
    await pushPendingSession({ videoId: t.videoId, endedAt: Date.now(), words: t.words });
  }
  await flushEncounters();
}

function resetTrack() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  track = null;
  renderedIndex = -2;
  removeOverlay(player());
}

function onCaptions(url: string, body: string) {
  const info = readTrackInfo(url);
  const videoId = info.videoId ?? currentVideoId();
  if (!videoId || videoId !== currentVideoId()) return; // 先読みされた別の動画の字幕
  if (!isEnglishTrack(info)) {
    // 日本語字幕などに切り替えたら標準表示に戻す
    if (track?.videoId === videoId) resetTrack();
    return;
  }
  const cues = parseJson3(body);
  if (!cues || cues.length === 0) return;

  const sameVideo = track?.videoId === videoId;
  track = {
    videoId,
    cues,
    segments: [],
    shownCues: new Set(),
    words: sameVideo && track ? track.words : {},
  };
  rerender();
}

function bindVideoEvents() {
  const v = video();
  if (!v || v.dataset.yveBound) return;
  v.dataset.yveBound = "1";
  v.addEventListener("play", schedule);
  v.addEventListener("seeked", rerender);
  v.addEventListener("pause", () => void flushEncounters());
  v.addEventListener("ended", () => void finishTrack("ended"));
}

async function main() {
  // 字幕の受け取りは保存データの読み込みを待たずに始める（取りこぼさないように）
  window.addEventListener("message", (event) => {
    if (event.source !== window || !isCaptionsMessage(event.data)) return;
    bindVideoEvents();
    onCaptions(event.data.url, event.data.body);
  });

  // YouTube は画面遷移でページを読み直さない
  document.addEventListener("yt-navigate-start", () => {
    void finishTrack("left");
    resetTrack();
  });
  document.addEventListener("yt-navigate-finish", bindVideoEvents);

  // CC ボタンの切り替えを即座に反映する
  document.addEventListener("click", (event) => {
    if ((event.target as Element | null)?.closest?.(".ytp-subtitles-button")) {
      setTimeout(rerender, 0);
    }
  });

  const state = await loadState();
  stats = state.wordStats;
  // 読み込み中に記録した分は残す
  for (const [id, e] of Object.entries(encounters)) {
    const saved = state.encounters[id];
    if (saved) e.count += saved.count;
  }
  encounters = { ...state.encounters, ...encounters };
  rerender();
  onWordStatsChanged((next) => {
    stats = next;
    rerender();
  });

  setInterval(() => void flushEncounters(), SAVE_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushEncounters();
  });
}

void main();

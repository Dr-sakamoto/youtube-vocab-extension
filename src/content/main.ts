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
import general from "../../data/general.json";
import vocab from "../../data/vocab.json";
import {
  findCueIndex,
  isEnglishTrack,
  parseCaptions,
  readTrackInfo,
  type Cue,
} from "../lib/captions";
import {
  annotateLine,
  buildDictionary,
  type GeneralDictionary,
  type Segment,
  type VocabEntry,
} from "../lib/dictionary";
import { recordEncounter, type Encounters } from "../lib/encounters";
import { applyAnswer, isStudyTarget, shouldGloss, type WordStats } from "../lib/mastery";
import { planQuiz } from "../lib/quizPlan";
import { log } from "../lib/log";
import { isCaptionsMessage } from "../lib/messages";
import { ensureOverlay, removeOverlay, renderLine } from "./overlay";
import { closeQuiz, isQuizOpen, showQuiz, type QuizQuestion } from "./quiz";
import {
  loadState,
  onWordStatsChanged,
  pushPendingSession,
  removePendingSession,
  saveEncounters,
  saveWordStats,
} from "./storage";

/** 途中で離れた動画も、これだけ語に出会っていれば視聴後テストの対象にする */
const MIN_WORDS_FOR_SESSION = 5;
const SAVE_INTERVAL_MS = 10_000;
/** 出題できる語がこれより少なければ視聴後テストは出さない */
const MIN_QUIZ_QUESTIONS = 3;

const dictionary = buildDictionary(vocab as VocabEntry[], general as unknown as GeneralDictionary);

let stats: WordStats = {};
let encounters: Encounters = {};
let encountersDirty = false;

interface Track {
  videoId: string;
  cues: Cue[];
  segments: (Segment[] | undefined)[];
  shownCues: Set<number>;
  words: Record<string, number>;
  /** 語ごとに、最初に出会った字幕の1行（視聴後テストで添える。保存はしない） */
  contexts: Record<string, string>;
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
/**
 * YouTube 側で字幕（CC）がオンになっているか。
 * ボタンが見つからない（YouTube の画面変更）ときは、字幕を受け取れている以上オンとみなす。
 */
function captionsOn(): boolean {
  const button = player()?.querySelector(".ytp-subtitles-button");
  if (!button) return true;
  return button.getAttribute("aria-pressed") === "true";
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
    if (!seg.entry || !isStudyTarget(seg.entry)) continue;
    const id = seg.entry.id;
    track.words[id] = (track.words[id] ?? 0) + 1;
    track.contexts[id] ??= track.cues[index].text;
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
      renderLine(root, segs, (entry) => isStudyTarget(entry) && shouldGloss(stats[entry.id]));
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

/** 動画を最後まで見たら、プレイヤーの上に視聴後テストを出す */
function startQuiz(t: Track) {
  const p = player();
  if (!p || isQuizOpen()) return;
  const plan = planQuiz({ videoWords: t.words, videoId: t.videoId, stats, encounters, now: Date.now() });
  const questions: QuizQuestion[] = [];
  for (const item of plan) {
    const entry = dictionary.byId.get(item.wordId);
    if (!entry) continue;
    questions.push({
      wordId: entry.id,
      prompt: entry.target,
      answers: entry.answers,
      context: t.videoId === track?.videoId ? t.contexts[entry.id] : undefined,
    });
  }
  if (questions.length < MIN_QUIZ_QUESTIONS) {
    log("出題できる語が少ないので視聴後テストは省略します", { count: questions.length });
    return;
  }
  log("視聴後テストを出します", { count: questions.length });
  showQuiz(p, questions, {
    onAnswer(wordId, correct) {
      stats = { ...stats, [wordId]: applyAnswer(stats[wordId], correct, Date.now()) };
      void saveWordStats(stats);
    },
    onClose() {
      void removePendingSession(t.videoId);
      rerender();
    },
  });
  cancelAutoplay();
}

/**
 * 次の動画への自動再生のカウントダウンを止める（テストの途中で別の動画に移らないように）。
 * 自動再生の設定そのものは変えない。
 */
function cancelAutoplay() {
  const deadline = Date.now() + 5_000;
  const tryCancel = () => {
    const button = document.querySelector<HTMLElement>(".ytp-autonav-endscreen-upnext-cancel-button");
    if (button && button.offsetParent !== null) {
      button.click();
      return;
    }
    if (Date.now() < deadline && isQuizOpen()) setTimeout(tryCancel, 250);
  };
  tryCancel();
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
  if (!videoId || videoId !== currentVideoId()) {
    log("別の動画の字幕なので使いません", { videoId });
    return;
  }
  if (!isEnglishTrack(info)) {
    log("英語以外の字幕なので標準表示のままにします", { lang: info.lang });
    // 日本語字幕などに切り替えたら標準表示に戻す
    if (track?.videoId === videoId) resetTrack();
    return;
  }
  const cues = parseCaptions(body);
  if (!cues || cues.length === 0) {
    log("字幕を解析できませんでした（標準表示のまま）", {
      fmt: new URL(url, location.href).searchParams.get("fmt"),
      bytes: body.length,
      head: body.slice(0, 80),
    });
    return;
  }
  log("英語字幕を読み込みました。訳付き字幕に切り替えます", {
    lang: info.lang,
    autoGenerated: info.autoGenerated,
    lines: cues.length,
  });

  const sameVideo = track?.videoId === videoId;
  track = {
    videoId,
    cues,
    segments: [],
    shownCues: new Set(),
    words: sameVideo && track ? track.words : {},
    contexts: sameVideo && track ? track.contexts : {},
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
  v.addEventListener("ended", () => {
    const t = track;
    void finishTrack("ended");
    if (t) startQuiz(t);
  });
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
    closeQuiz();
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

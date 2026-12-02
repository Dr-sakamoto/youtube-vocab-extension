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
import forms from "../../data/forms.json";
import general from "../../data/general.json";
import vocab from "../../data/vocab.json";
import {
  findCueIndex,
  isEnglishTrack,
  parseCaptions,
  readTrackInfo,
  type Cue,
} from "../lib/captions";
import { postJson } from "../lib/api";
import {
  annotateLine,
  buildDictionary,
  glossOf,
  type FormRanks,
  type GeneralDictionary,
  type Segment,
  type VocabEntry,
} from "../lib/dictionary";
import { recordEncounter, type Encounters } from "../lib/encounters";
import { applyAnswer, isStudyTarget, shouldGloss, type WordStats } from "../lib/mastery";
import { buildChoices } from "../lib/choices";
import { planQuiz } from "../lib/quizPlan";
import { buildGlossBatches } from "../lib/glossBatches";
import { cueKey, trackCacheKey, type CachedGloss } from "../lib/glossCache";
import { log } from "../lib/log";
import { isCaptionsMessage } from "../lib/messages";
import { ensureOverlay, removeOverlay, renderLine } from "./overlay";
import { closeQuiz, isQuizOpen, showQuiz, type QuizQuestion } from "./quiz";
import { readSyncCodeFromHash, SYNC_HASH_KEY } from "../lib/sync";
import { initSync, syncNow } from "./syncClient";
import { closeSyncPanel, showSyncPanel } from "./syncPanel";
import { ensureQuizButton, flashButton, removeQuizButton } from "./quizButton";
import {
  loadState,
  onWordStatsChanged,
  loadGlossCache,
  pushPendingSession,
  removePendingSession,
  saveEncounters,
  saveGlossCache,
  saveWordStats,
} from "./storage";

/** 途中で離れた動画も、これだけ語に出会っていれば視聴後テストの対象にする */
const MIN_WORDS_FOR_SESSION = 5;
const SAVE_INTERVAL_MS = 10_000;
/** 出題できる語がこれより少なければ視聴後テストは出さない */
const MIN_QUIZ_QUESTIONS = 3;

const dictionary = buildDictionary(
  vocab as VocabEntry[],
  general as unknown as GeneralDictionary,
  forms as FormRanks,
);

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
  /** AI の文脈訳：行ごとに「何番目の区間 → 訳」（届くまでは辞書の訳を出す） */
  aiGlosses: (Map<number, string> | undefined)[];
  /** 語ごとに、最初に届いた文脈訳（視聴後テストの正解に加える） */
  contextGlosses: Record<string, string>;
  /** 文脈訳を頼み済みの行 */
  glossRequested: Set<number>;
  /** AI が訳を返さなかった語（固有名詞）。視聴後テストに出さない */
  noGloss: Set<string>;
  /** 文脈訳の保存先（字幕トラックごと）と、保存する内容 */
  cacheKey: string;
  cachedGlosses: Record<string, CachedGloss>;
}

/** 文脈訳の1リクエストの待ち時間の上限 */
const GLOSS_TIMEOUT_MS = 20_000;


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

/** その語に訳を出すか（学習の対象で、まだ定着していない） */
function wantsGloss(entry: VocabEntry): boolean {
  return isStudyTarget(entry) && shouldGloss(stats[entry.id]);
}

/**
 * 字幕を読み込んだら、訳を出す語を含む行を vocab-app に送り、文脈に合った訳をもらう。
 * 今の再生位置に近い行から順に送る。失敗したら打ち切り、辞書の訳のまま表示を続ける。
 */
async function requestContextGlosses(t: Track) {
  const lines = t.cues.map((cue, i) => {
    t.segments[i] ??= annotateLine(cue.text, dictionary);
    return { text: cue.text, segments: t.segments[i] as Segment[] };
  });
  const restored = await restoreCachedGlosses(t);
  if (track !== t) return;
  if (restored > 0) log("保存してある文脈訳を使います", { words: restored });
  let received = 0;
  let requests = 0;
  for (;;) {
    if (track !== t) return; // 別の動画・別の字幕に切り替わった
    // 1回送るたびに今の再生位置から選び直す（シークした先を優先する）
    const startMs = (video()?.currentTime ?? 0) * 1000;
    const current = findCueIndex(t.cues, startMs);
    const start = current >= 0 ? current : nearestCueAfter(t.cues, startMs);
    const [batch] = buildGlossBatches(lines, start, wantsGloss, t.glossRequested);
    if (!batch) break;
    for (const line of batch) t.glossRequested.add(line.cueIndex);
    requests++;
    const res = await postJson<{ glosses: string[][] | null }>(
      "/api/gloss",
      { lines: batch.map((l) => ({ text: l.text, words: l.words })) },
      GLOSS_TIMEOUT_MS,
    );
    if (!res?.glosses || track !== t) return;
    batch.forEach((line, i) => {
      line.segIndexes.forEach((segIndex, j) => {
        const gloss = res.glosses?.[i]?.[j] ?? "";
        // 訳せなかった語も空で残し、見直したときに頼み直さない
        t.cachedGlosses[cueKey(t.cues[line.cueIndex].startMs, segIndex)] = [line.words[j], gloss];
        if (!gloss) {
          applyNoGloss(t, line.cueIndex, segIndex);
          return;
        }
        applyGloss(t, line.cueIndex, segIndex, gloss);
        received++;
      });
    });
    void saveGlossCache(t.cacheKey, t.cachedGlosses);
  }
  if (requests > 0) log("文脈に合わせた訳を受け取りました", { words: received, requests });
}

function applyGloss(t: Track, cueIndex: number, segIndex: number, gloss: string) {
  (t.aiGlosses[cueIndex] ??= new Map()).set(segIndex, gloss);
  const seg = t.segments[cueIndex]?.[segIndex];
  // 文脈訳は字幕に出た形のまま（rebelled → 反抗した）。視聴後テストは見出しの形
  // （rebel against）で出すので、見出しと同じ形で出会ったときの訳だけを正解に加える
  if (seg?.entry && isHeadwordForm(seg.text, seg.entry.target)) {
    t.contextGlosses[seg.entry.id] ??= gloss;
  }
  if (cueIndex === renderedIndex) rerender();
}

/**
 * AI が訳を返さなかった語（人名・地名などの固有名詞）は、辞書の訳も消す。
 * 自動生成の字幕は小文字だけなので、大文字では固有名詞を見分けられないため AI の判断に任せる。
 * その動画の視聴後テストにも出さない。
 */
function applyNoGloss(t: Track, cueIndex: number, segIndex: number) {
  (t.aiGlosses[cueIndex] ??= new Map()).set(segIndex, "");
  const id = t.segments[cueIndex]?.[segIndex]?.entry?.id;
  if (id) {
    t.noGloss.add(id);
    delete t.words[id];
    // この動画でしか出会っていなければ、出会った記録からも外す（復習に出さない）
    const e = encounters[id];
    if (e && e.videoIds.every((v) => v === t.videoId)) {
      const { [id]: _removed, ...rest } = encounters;
      encounters = rest;
      encountersDirty = true;
    }
  }
  if (cueIndex === renderedIndex) rerender();
}

function isHeadwordForm(surface: string, target: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();
  return norm(surface) === norm(target);
}

/**
 * 前に見たときの文脈訳を戻し、その行は頼み済みにする。
 * 語の表記が今の区間と違う（辞書の更新で区切りが変わった）ものは使わない。
 */
async function restoreCachedGlosses(t: Track): Promise<number> {
  const cached = await loadGlossCache(t.cacheKey);
  let restored = 0;
  t.cues.forEach((cue, cueIndex) => {
    t.segments[cueIndex]?.forEach((seg, segIndex) => {
      const hit = cached[cueKey(cue.startMs, segIndex)];
      if (!hit || hit[0] !== seg.text) return;
      t.cachedGlosses[cueKey(cue.startMs, segIndex)] = hit;
      t.glossRequested.add(cueIndex);
      if (hit[1]) {
        applyGloss(t, cueIndex, segIndex, hit[1]);
        restored++;
      } else {
        applyNoGloss(t, cueIndex, segIndex);
      }
    });
  });
  return restored;
}

/** timeMs 以降に始まる最初の行（行と行の間の無音にいるときの開始位置） */
function nearestCueAfter(cues: Cue[], timeMs: number): number {
  const i = cues.findIndex((cue) => cue.startMs >= timeMs);
  return i < 0 ? cues.length : i;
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
    if (!seg.entry || !isStudyTarget(seg.entry) || track.noGloss.has(seg.entry.id)) continue;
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
  ensureQuizButton(p, openQuizFromButton);
  const index = captionsOn() ? findCueIndex(track.cues, v.currentTime * 1000) : -1;
  if (index !== renderedIndex) {
    renderedIndex = index;
    if (index < 0) {
      renderLine(root, null, () => null);
    } else {
      const segs = segmentsAt(index);
      const ai = track.aiGlosses[index];
      // AI の訳が空（固有名詞）なら訳を出さない。まだ届いていなければ辞書の訳
      renderLine(root, segs, (seg, i) =>
        seg.entry && wantsGloss(seg.entry) ? (ai?.has(i) ? ai.get(i) || null : glossOf(seg.entry)) : null,
      );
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

let pool: string[] | null = null;
/** 4択の誤答の候補：vocab-app の語彙の訳（学習者が見たことのある難しさの訳から選ぶ） */
function distractorPool(): string[] {
  pool ??= [...new Set((vocab as VocabEntry[]).map((e) => glossOf(e)).filter(Boolean))];
  return pool;
}

/**
 * 視聴後テストを出す。動画を最後まで見たとき（3問以上あるとき）と、「テスト」ボタンを
 * 押したとき（1問からでも）に呼ぶ。出した問題の数を返す（出さなければ 0）。
 */
function startQuiz(t: Track, minQuestions: number = MIN_QUIZ_QUESTIONS): number {
  const p = player();
  if (!p || isQuizOpen()) return 0;
  const plan = planQuiz({ videoWords: t.words, videoId: t.videoId, stats, encounters, now: Date.now() });
  const questions: QuizQuestion[] = [];
  for (const item of plan) {
    const entry = dictionary.byId.get(item.wordId);
    if (!entry || t.noGloss.has(entry.id)) continue;
    const contextGloss = t.contextGlosses[entry.id];
    const correct = contextGloss ?? glossOf(entry);
    const answers = [...new Set([correct, ...entry.answers])];
    questions.push({
      wordId: entry.id,
      prompt: entry.target,
      choices: buildChoices(correct, answers, distractorPool()),
      answers,
      context: t.videoId === track?.videoId ? t.contexts[entry.id] : undefined,
    });
  }
  if (questions.length < minQuestions || questions.length === 0) {
    log("出題できる語が少ないので視聴後テストは省略します", { count: questions.length });
    return 0;
  }
  log("視聴後テストを出します", { count: questions.length });
  showQuiz(p, questions, {
    onAnswer(wordId, correct) {
      stats = { ...stats, [wordId]: applyAnswer(stats[wordId], correct, Date.now()) };
      void saveWordStats(stats);
    },
    onClose() {
      closeSyncPanel();
      void removePendingSession(t.videoId);
      rerender();
      // 答えた分をほかの端末へ（同期コードがあるときだけ）
      void syncNow();
    },
    onSync() {
      showSyncPanel(p);
    },
  });
  cancelAutoplay();
  return questions.length;
}

/** 「テスト」ボタン：再生を止めて、その時点までに出会った語でテストを出す */
function openQuizFromButton(button: HTMLButtonElement) {
  if (!track || isQuizOpen()) return;
  const v = video();
  const wasPlaying = v ? !v.paused : false;
  v?.pause();
  if (startQuiz(track, 1) === 0) {
    flashButton(button, "まだ語がありません");
    if (wasPlaying) void v?.play();
  }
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
  removeQuizButton();
}

function onCaptions(url: string, body: string) {
  const info = readTrackInfo(url);
  const videoId = info.videoId ?? currentVideoId();
  if (!videoId || videoId !== currentVideoId()) {
    log("別の動画の字幕なので使いません", { videoId });
    return;
  }
  // 前の動画のまま次の動画の字幕が届いた（画面遷移の合図 yt-navigate-start が無い
  // スマホ版 m.youtube.com など）。前の動画を「途中で離れた」として締めくくる
  if (track && track.videoId !== videoId) {
    void finishTrack("left");
    closeQuiz();
    closeSyncPanel();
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
    aiGlosses: [],
    glossRequested: new Set(),
    noGloss: new Set(),
    cacheKey: trackCacheKey(videoId, info.lang, info.autoGenerated),
    cachedGlosses: {},
    contextGlosses: sameVideo && track ? track.contextGlosses : {},
  };
  rerender();
  void requestContextGlosses(track);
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

/**
 * 別の端末から開いたリンク（#yve-sync=コード）の同期コードを読み、URL からは消す
 * （履歴やブックマークにコードを残さない）。YouTube が URL を書き換える前に読む。
 */
function takeSyncCodeFromLink(): string | null {
  if (!location.hash.includes(SYNC_HASH_KEY)) return null;
  const code = readSyncCodeFromHash(location.hash);
  try {
    history.replaceState(history.state, "", location.pathname + location.search);
  } catch {
    // 消せなくても続ける
  }
  return code;
}

async function main() {
  const codeFromLink = takeSyncCodeFromLink();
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
    closeSyncPanel();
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
  // 端末間の同期（コードがあるときだけ）。届いた記録は字幕の訳に反映する
  void initSync(
    {
      getStats: () => stats,
      setStats(next) {
        stats = next;
        void saveWordStats(stats);
        rerender();
      },
    },
    codeFromLink,
  );

  setInterval(() => void flushEncounters(), SAVE_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushEncounters();
  });
}

void main();

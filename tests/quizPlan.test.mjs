import { test } from "node:test";
import assert from "node:assert/strict";
import { recordEncounter, MAX_VIDEOS } from "../src/lib/encounters.ts";
import { isDueForReview, isRetained, isWeak, shouldGloss } from "../src/lib/mastery.ts";
import { planQuiz } from "../src/lib/quizPlan.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const fixed = () => 0;

test("定着の判定は vocab-app と同じ（正解2回以上・誤答1回につき正解2回）", () => {
  assert.equal(isRetained(undefined), false);
  assert.equal(isRetained({ correct: 1, wrong: 0 }), false);
  assert.equal(isRetained({ correct: 2, wrong: 0 }), true);
  assert.equal(isRetained({ correct: 3, wrong: 2 }), false);
  assert.equal(isRetained({ correct: 4, wrong: 2 }), true);
});

test("定着した語だけ訳を消す", () => {
  assert.equal(shouldGloss(undefined), true);
  assert.equal(shouldGloss({ correct: 2, wrong: 0 }), false);
});

test("苦手・忘れかけの判定", () => {
  assert.equal(isWeak({ correct: 1, wrong: 1 }), true);
  assert.equal(isWeak({ correct: 0, wrong: 0 }), false);
  assert.equal(isDueForReview({ correct: 1, wrong: 0, correctStreak: 2, lastAnswered: NOW - 2 * DAY }, NOW), false);
  assert.equal(isDueForReview({ correct: 1, wrong: 0, correctStreak: 2, lastAnswered: NOW - 3 * DAY }, NOW), true);
  assert.equal(isDueForReview({ correct: 0, wrong: 0 }, NOW), false);
});

test("出会った記録：回数を数え、動画は新しい順・重複なし・上限あり", () => {
  let e = {};
  e = recordEncounter(e, "w", "v1", 1);
  e = recordEncounter(e, "w", "v2", 2);
  e = recordEncounter(e, "w", "v1", 3);
  assert.deepEqual(e.w, { count: 3, lastSeen: 3, videoIds: ["v1", "v2"] });
  for (let i = 0; i < MAX_VIDEOS + 5; i++) e = recordEncounter(e, "w", `x${i}`, i);
  assert.equal(e.w.videoIds.length, MAX_VIDEOS);
});

function videoWords(n) {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${i}`, n - i]));
}

test("復習候補が3つ以上なら 動画5 + 復習3", () => {
  const stats = {
    weak1: { correct: 0, wrong: 2, lastAnswered: NOW - DAY },
    weak2: { correct: 1, wrong: 1, lastAnswered: NOW - DAY },
    due1: { correct: 2, wrong: 0, correctStreak: 1, lastAnswered: NOW - 5 * DAY },
  };
  const plan = planQuiz({ videoWords: videoWords(10), videoId: "now", stats, encounters: {}, now: NOW, random: fixed });
  assert.equal(plan.length, 8);
  assert.equal(plan.filter((q) => q.reason === "video").length, 5);
  assert.deepEqual(
    plan.filter((q) => q.reason !== "video").map((q) => q.reason),
    ["weak", "weak", "due"],
  );
});

test("復習候補が足りなければ動画の語で埋め、無ければ動画だけ", () => {
  const stats = { weak1: { correct: 0, wrong: 1, lastAnswered: NOW - DAY } };
  const one = planQuiz({ videoWords: videoWords(10), videoId: "now", stats, encounters: {}, now: NOW, random: fixed });
  assert.equal(one.filter((q) => q.reason === "video").length, 7);
  assert.equal(one.length, 8);
  const none = planQuiz({ videoWords: videoWords(10), videoId: "now", stats: {}, encounters: {}, now: NOW, random: fixed });
  assert.equal(none.length, 8);
  assert.ok(none.every((q) => q.reason === "video"));
});

test("動画の語は出た回数の多い順、定着済みは出さない", () => {
  const stats = { v0: { correct: 3, wrong: 0, lastAnswered: NOW - 10 * 60 * 1000, correctStreak: 3 } };
  const plan = planQuiz({ videoWords: videoWords(4), videoId: "now", stats, encounters: {}, now: NOW, random: fixed });
  assert.deepEqual(plan.map((q) => q.wordId), ["v1", "v2", "v3"]);
});

test("動画の語が少なければ復習で埋める（過去の動画に出た語も使う）", () => {
  const encounters = {
    past1: { count: 5, lastSeen: 1, videoIds: ["old"] },
    past2: { count: 9, lastSeen: 1, videoIds: ["old"] },
    onlyNow: { count: 9, lastSeen: 1, videoIds: ["now"] },
  };
  const stats = { weak1: { correct: 0, wrong: 1, lastAnswered: NOW - DAY } };
  const plan = planQuiz({ videoWords: videoWords(2), videoId: "now", stats, encounters, now: NOW, random: fixed });
  assert.deepEqual(plan.map((q) => q.wordId), ["v0", "v1", "weak1", "past2", "past1"]);
});

test("同じ語を二度出さない・直前に解いた語は忘れかけに数えない", () => {
  const stats = {
    v0: { correct: 0, wrong: 1, lastAnswered: NOW - DAY },
    fresh: { correct: 0, wrong: 0, correctStreak: 0, lastAnswered: NOW - 60 * 1000 },
  };
  const plan = planQuiz({ videoWords: videoWords(3), videoId: "now", stats, encounters: {}, now: NOW, random: fixed });
  const ids = plan.map((q) => q.wordId);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes("fresh"));
});

/**
 * 視聴後テスト（8問）の画面。動画を最後まで見たときに、プレイヤーの上に1枚の小テストとして出す。
 *
 * vocab-app の小テストと同じ流れ：日本語訳を打って Enter で次の問題へ。
 * 正誤は答えたその場で、回答欄の枠色と ◯✕・正解の訳だけで見せる（確認ボタンや演出は挟まない）。
 * 端末内の採点で正解にならなかった回答は AI 採点（remoteGrade）に回し、結果を待たずに次の問題へ進む。
 * 全問答えたら、間違えた語だけを下にまとめて読み返せるようにする。
 */
import { gradeAnswer } from "../lib/grade";

export interface QuizQuestion {
  wordId: string;
  /** 出題する英単語（字幕に出た形ではなく見出し） */
  prompt: string;
  answers: string[];
  /** 動画のどの字幕で出会ったか（その動画の語だけ。保存はしない） */
  context?: string;
}

interface QuizHandlers {
  onAnswer(wordId: string, correct: boolean): void;
  onClose(): void;
  /** AI 採点。正解なら true、不正解なら false、使えなければ null（端末内の判定のまま） */
  remoteGrade?(question: QuizQuestion, input: string): Promise<boolean | null>;
}

const ROOT_ID = "yve-quiz";
const STYLE_ID = "yve-quiz-style";

const CSS = `
#${ROOT_ID} {
  position: absolute; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, 0.72); pointer-events: auto;
  font-family: "YouTube Noto", Roboto, Arial, "Hiragino Sans", "Yu Gothic UI", sans-serif;
}
#${ROOT_ID} .yve-card {
  width: min(680px, 94%); max-height: 92%; overflow: auto; box-sizing: border-box;
  background: #16181d; color: #f1f1f1; border-radius: 12px; padding: 14px 18px 16px;
  font-size: 15px; line-height: 1.4; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}
#${ROOT_ID} .yve-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
#${ROOT_ID} .yve-title { font-weight: 700; font-size: 16px; }
#${ROOT_ID} .yve-close {
  background: none; border: 0; color: #aaa; font-size: 22px; line-height: 1; cursor: pointer; padding: 2px 6px;
}
#${ROOT_ID} .yve-q {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 4px 12px; align-items: center;
  padding: 5px 0; border-top: 1px solid #2a2d34;
}
#${ROOT_ID} .yve-word { font-size: 17px; font-weight: 700; color: #ffd866; }
#${ROOT_ID} .yve-ctx {
  font-size: 12px; color: #9aa0a6; overflow: hidden; display: -webkit-box;
  -webkit-line-clamp: 1; -webkit-box-orient: vertical;
}
#${ROOT_ID} .yve-input {
  width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; color: #fff;
  background: #0e0f12; border: 2px solid #3a3e47; border-radius: 6px; padding: 4px 8px; outline: none;
}
#${ROOT_ID} .yve-input:focus { border-color: #8ab4f8; }
#${ROOT_ID} .is-correct .yve-input { border-color: #3ecf8e; }
#${ROOT_ID} .is-wrong .yve-input { border-color: #ff6b6b; }
#${ROOT_ID} .is-pending .yve-input { border-color: #e0b84d; border-style: dashed; }
#${ROOT_ID} .yve-result { grid-column: 2; font-size: 13px; color: #c8c8c8; }
#${ROOT_ID} .yve-result:empty { display: none; }
#${ROOT_ID} .is-correct .yve-mark { color: #3ecf8e; font-weight: 700; }
#${ROOT_ID} .is-wrong .yve-mark { color: #ff6b6b; font-weight: 700; }
#${ROOT_ID} .yve-foot { margin-top: 10px; padding-top: 10px; border-top: 1px solid #2a2d34; }
#${ROOT_ID} .yve-score { font-weight: 700; font-size: 16px; }
#${ROOT_ID} .yve-review { margin: 6px 0 10px; padding-left: 1.2em; color: #ddd; }
#${ROOT_ID} .yve-done {
  font: inherit; font-weight: 700; color: #16181d; background: #ffd866; border: 0; border-radius: 6px;
  padding: 7px 16px; cursor: pointer;
}
#${ROOT_ID} .yve-hint { font-size: 12px; color: #9aa0a6; }
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function isQuizOpen(): boolean {
  return document.getElementById(ROOT_ID) !== null;
}

export function closeQuiz(): void {
  document.getElementById(ROOT_ID)?.remove();
}

export function showQuiz(player: HTMLElement, questions: QuizQuestion[], handlers: QuizHandlers): void {
  closeQuiz();
  if (!document.getElementById(STYLE_ID)) {
    const style = el("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const root = el("div");
  root.id = ROOT_ID;
  const card = el("div", "yve-card");
  root.appendChild(card);

  // 入力中のキーを YouTube のショートカット（k で一時停止、f で全画面など）に渡さない
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    handlers.onClose();
  };

  for (const type of ["keydown", "keyup", "keypress"] as const) {
    card.addEventListener(type, (event) => {
      if (type === "keydown" && (event as KeyboardEvent).key === "Escape") close();
      event.stopPropagation();
    });
  }

  const head = el("div", "yve-head");
  head.append(el("div", "yve-title", `視聴後テスト（${questions.length}問）`));
  const closeButton = el("button", "yve-close", "×");
  closeButton.type = "button";
  closeButton.title = "閉じる（Esc）";
  closeButton.addEventListener("click", close);
  head.append(closeButton);
  card.append(head, el("div", "yve-hint", "日本語訳を入力して Enter"));

  /** null＝未回答、"pending"＝AI 採点待ち */
  const results: (boolean | null | "pending")[] = questions.map(() => null);
  let finished = false;
  const inputs: HTMLInputElement[] = [];
  const foot = el("div", "yve-foot");

  const finish = () => {
    if (finished || closed) return;
    finished = true;
    const score = results.filter(Boolean).length;
    foot.replaceChildren(el("div", "yve-score", `${questions.length}問中 ${score}問 正解`));
    const missed = questions.filter((_, i) => results[i] === false);
    if (missed.length > 0) {
      const list = el("ul", "yve-review");
      for (const q of missed) list.append(el("li", undefined, `${q.prompt}：${q.answers.join("、")}`));
      foot.append(list);
    }
    const done = el("button", "yve-done", "閉じる");
    done.type = "button";
    done.addEventListener("click", close);
    foot.append(done);
    done.focus();
  };

  questions.forEach((q, i) => {
    const row = el("div", "yve-q");
    const left = el("div");
    left.append(el("div", "yve-word", q.prompt));
    if (q.context) left.append(el("div", "yve-ctx", q.context));
    const input = el("input", "yve-input");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", `${q.prompt} の日本語訳`);
    const result = el("div", "yve-result");
    row.append(left, input, result);
    card.append(row);
    inputs.push(input);

    input.addEventListener("keydown", (event) => {
      // 日本語入力の変換確定の Enter では答えない
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (results[i] !== null) return;
      const answer = input.value;
      input.readOnly = true;

      const settle = (correct: boolean) => {
        results[i] = correct;
        row.classList.remove("is-pending");
        row.classList.add(correct ? "is-correct" : "is-wrong");
        result.replaceChildren(
          el("span", "yve-mark", correct ? "◯ " : "✕ "),
          document.createTextNode(q.answers.join("、")),
        );
        handlers.onAnswer(q.wordId, correct);
        if (results.every((r) => r === true || r === false)) finish();
      };

      const local = gradeAnswer(answer, q.answers);
      if (local.correct || local.status === "blank" || !handlers.remoteGrade) {
        settle(local.correct);
      } else {
        results[i] = "pending";
        row.classList.add("is-pending");
        result.replaceChildren(el("span", "yve-mark", "… "), document.createTextNode("AI が採点中"));
        handlers
          .remoteGrade(q, answer)
          .then((verdict) => settle(verdict === true))
          .catch(() => settle(false));
      }

      const next = results.findIndex((r, j) => r === null && j > i);
      const rest = next >= 0 ? next : results.findIndex((r) => r === null);
      if (rest >= 0) inputs[rest].focus();
    });
  });

  card.append(foot);
  player.appendChild(root);
  inputs[0]?.focus();
}

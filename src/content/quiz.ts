/**
 * 視聴後テスト（8問・4択）の画面。動画を最後まで見たときに、プレイヤーの上に1枚の小テストとして出す。
 *
 * 習慣にしてもらうことを優先して4択にしている（記述式の「思い出す」負荷は vocab-app が担う）。
 * 数字キー 1〜4 かクリックで答えると、その場で ◯✕ と正解を見せて次の問題へ進む。
 * 確認ボタンや演出は挟まない。全問答えたら、間違えた語だけを下にまとめる。
 */
import type { Choices } from "../lib/choices";

export interface QuizQuestion {
  wordId: string;
  /** 出題する英単語（見出し） */
  prompt: string;
  choices: Choices;
  /** 正解として示す訳（間違えた語のまとめに出す） */
  answers: string[];
  /** 動画のどの字幕で出会ったか（その動画の語だけ。保存はしない） */
  context?: string;
}

interface QuizHandlers {
  onAnswer(wordId: string, correct: boolean): void;
  onClose(): void;
  /** 「同期」を押したとき（端末の同期の画面を開く） */
  onSync?(): void;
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
  width: min(760px, 94%); max-height: 92%; overflow: auto; box-sizing: border-box; outline: none;
  background: #16181d; color: #f1f1f1; border-radius: 12px; padding: 12px 18px 14px;
  font-size: 15px; line-height: 1.4; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}
#${ROOT_ID} .yve-head { display: flex; align-items: center; justify-content: space-between; }
#${ROOT_ID} .yve-title { font-weight: 700; font-size: 16px; }
#${ROOT_ID} .yve-hint { font-size: 12px; color: #9aa0a6; margin-bottom: 4px; }
#${ROOT_ID} .yve-tools { display: flex; align-items: center; gap: 4px; }
#${ROOT_ID} .yve-sync-open {
  background: none; border: 1px solid #3a3e47; border-radius: 6px; color: #aaa; cursor: pointer;
  font: inherit; font-size: 12px; padding: 2px 8px;
}
#${ROOT_ID} .yve-sync-open:hover { color: #fff; border-color: #8ab4f8; }
#${ROOT_ID} .yve-close {
  background: none; border: 0; color: #aaa; font-size: 22px; line-height: 1; cursor: pointer; padding: 2px 6px;
}
#${ROOT_ID} .yve-q {
  display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.4fr); gap: 4px 12px; align-items: center;
  padding: 6px 8px; margin: 0 -8px; border-top: 1px solid #2a2d34; border-radius: 6px;
}
#${ROOT_ID} .yve-q.is-active { background: #1f232b; }
#${ROOT_ID} .yve-word { font-size: 17px; font-weight: 700; color: #ffd866; }
#${ROOT_ID} .yve-mark { font-weight: 700; margin-right: 4px; }
#${ROOT_ID} .is-correct .yve-mark { color: #3ecf8e; }
#${ROOT_ID} .is-wrong .yve-mark { color: #ff6b6b; }
#${ROOT_ID} .yve-ctx {
  font-size: 12px; color: #9aa0a6; overflow: hidden; display: -webkit-box;
  -webkit-line-clamp: 1; -webkit-box-orient: vertical;
}
#${ROOT_ID} .yve-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
#${ROOT_ID} .yve-opt {
  font: inherit; font-size: 14px; text-align: left; color: #eee; background: #0e0f12; cursor: pointer;
  border: 2px solid #3a3e47; border-radius: 6px; padding: 4px 8px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
#${ROOT_ID} .yve-opt:hover:not(:disabled) { border-color: #8ab4f8; }
#${ROOT_ID} .yve-opt:disabled { cursor: default; color: #888; }
#${ROOT_ID} .yve-opt .yve-key { color: #9aa0a6; margin-right: 6px; font-size: 12px; }
#${ROOT_ID} .yve-opt.is-answer { border-color: #3ecf8e; color: #fff; }
#${ROOT_ID} .yve-opt.is-chosen-wrong { border-color: #ff6b6b; color: #fff; }
#${ROOT_ID} .yve-foot { margin-top: 10px; padding-top: 10px; border-top: 1px solid #2a2d34; }
#${ROOT_ID} .yve-score { font-weight: 700; font-size: 16px; }
#${ROOT_ID} .yve-review { margin: 6px 0 10px; padding-left: 1.2em; color: #ddd; }
#${ROOT_ID} .yve-done {
  font: inherit; font-weight: 700; color: #16181d; background: #ffd866; border: 0; border-radius: 6px;
  padding: 7px 16px; cursor: pointer;
}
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
  card.tabIndex = -1;
  root.appendChild(card);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    handlers.onClose();
  };

  const head = el("div", "yve-head");
  head.append(el("div", "yve-title", `視聴後テスト（${questions.length}問）`));
  const closeButton = el("button", "yve-close", "×");
  closeButton.type = "button";
  closeButton.title = "閉じる（Esc）";
  closeButton.addEventListener("click", close);
  const tools = el("div", "yve-tools");
  if (handlers.onSync) {
    const syncButton = el("button", "yve-sync-open", "同期");
    syncButton.type = "button";
    syncButton.title = "ほかの端末（iPhone など）と覚えた単語の記録を共有する";
    syncButton.addEventListener("click", () => handlers.onSync?.());
    tools.append(syncButton);
  }
  tools.append(closeButton);
  head.append(tools);
  card.append(head, el("div", "yve-hint", "1〜4 のキーかクリックで答える"));

  const results: (boolean | null)[] = questions.map(() => null);
  const rows: { row: HTMLElement; buttons: HTMLButtonElement[]; mark: HTMLElement }[] = [];
  const foot = el("div", "yve-foot");
  let active = 0;

  const setActive = (index: number) => {
    rows.forEach((r, i) => r.row.classList.toggle("is-active", i === index));
    active = index;
    rows[index]?.row.scrollIntoView({ block: "nearest" });
  };

  const finish = () => {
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
    done.scrollIntoView({ block: "nearest" });
  };

  const answer = (i: number, choice: number) => {
    if (results[i] !== null) return;
    const q = questions[i];
    const correct = choice === q.choices.correctIndex;
    results[i] = correct;
    const { row, buttons, mark } = rows[i];
    row.classList.add(correct ? "is-correct" : "is-wrong");
    mark.textContent = correct ? "◯" : "✕";
    buttons.forEach((b, j) => {
      b.disabled = true;
      if (j === q.choices.correctIndex) b.classList.add("is-answer");
      else if (j === choice) b.classList.add("is-chosen-wrong");
    });
    handlers.onAnswer(q.wordId, correct);
    const next = results.findIndex((r, j) => r === null && j > i);
    const rest = next >= 0 ? next : results.findIndex((r) => r === null);
    if (rest >= 0) setActive(rest);
    else {
      setActive(-1);
      finish();
    }
  };

  questions.forEach((q, i) => {
    const row = el("div", "yve-q");
    const left = el("div");
    const title = el("div", "yve-word");
    const mark = el("span", "yve-mark");
    title.append(mark, document.createTextNode(q.prompt));
    left.append(title);
    if (q.context) left.append(el("div", "yve-ctx", q.context));
    const opts = el("div", "yve-opts");
    const buttons = q.choices.options.map((option, j) => {
      const button = el("button", "yve-opt");
      button.type = "button";
      button.title = option;
      button.append(el("span", "yve-key", String(j + 1)), document.createTextNode(option));
      button.addEventListener("click", () => {
        answer(i, j);
        card.focus();
      });
      opts.append(button);
      return button;
    });
    row.append(left, opts);
    card.append(row);
    rows.push({ row, buttons, mark });
  });

  // 入力中のキーを YouTube のショートカット（k で一時停止、数字で頭出しなど）に渡さない
  for (const type of ["keydown", "keyup", "keypress"] as const) {
    card.addEventListener(type, (event) => {
      const key = (event as KeyboardEvent).key;
      if (type === "keydown") {
        if (key === "Escape") close();
        else if (/^[1-4]$/.test(key) && active >= 0) answer(active, Number(key) - 1);
      }
      event.stopPropagation();
    });
  }

  card.append(foot);
  player.appendChild(root);
  setActive(0);
  card.focus();
}

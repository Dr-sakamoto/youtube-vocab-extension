/**
 * プレイヤー下のボタン列（字幕・設定ボタンの並び）に置く「テスト」ボタン。
 *
 * 視聴後テストは動画を最後まで見たときに出るが、途中でやめると一度も出ない。
 * このボタンでいつでも開けるようにする。押したときだけ動くので、視聴の邪魔はしない。
 */

const BUTTON_ID = "yve-quiz-button";
const STYLE_ID = "yve-quiz-button-style";

const CSS = `
#${BUTTON_ID} {
  width: auto !important; padding: 0 10px !important; vertical-align: top;
  display: inline-flex !important; align-items: center; justify-content: center;
  font: 700 13px "YouTube Noto", Roboto, Arial, "Hiragino Sans", sans-serif;
  color: #ffd866; opacity: 0.9; white-space: nowrap;
}
#${BUTTON_ID}:hover { opacity: 1; }
`;

export function ensureQuizButton(player: HTMLElement, onClick: (button: HTMLButtonElement) => void): void {
  const controls = player.querySelector(".ytp-right-controls");
  if (!controls || controls.querySelector(`#${BUTTON_ID}`)) return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const button = document.createElement("button");
  button.id = BUTTON_ID;
  button.className = "ytp-button";
  button.type = "button";
  button.textContent = "テスト";
  button.title = "視聴後テストを開く（この動画で出会った語）";
  button.setAttribute("aria-label", button.title);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick(button);
  });
  controls.prepend(button);
}

export function removeQuizButton(): void {
  document.getElementById(BUTTON_ID)?.remove();
}

/** 押しても出せる問題が無いとき、ボタンの文字で短く知らせる */
export function flashButton(button: HTMLButtonElement, text: string): void {
  const original = "テスト";
  button.textContent = text;
  setTimeout(() => {
    button.textContent = original;
  }, 1800);
}

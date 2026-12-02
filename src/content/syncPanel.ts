/**
 * 端末の同期の画面。視聴後テストの「同期」から開く（再生中に勝手には出さない）。
 *
 * - コードが無ければ：この端末でコードを作る／別の端末のコードを入れる
 * - コードがあれば：コードと、iPhone などで開くとコードが入るリンクを見せる。今すぐ同期・やめる
 */
import { formatSyncCode, generateSyncCode, normalizeSyncCode, syncLink } from "../lib/sync";
import { currentSyncSettings, setSyncCode, syncNow } from "./syncClient";

const ROOT_ID = "yve-sync";
const STYLE_ID = "yve-sync-style";

const CSS = `
#${ROOT_ID} {
  position: absolute; inset: 0; z-index: 1001; display: flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, 0.6); pointer-events: auto;
  font-family: "YouTube Noto", Roboto, Arial, "Hiragino Sans", "Yu Gothic UI", sans-serif;
}
#${ROOT_ID} .yve-card {
  width: min(520px, 94%); max-height: 92%; overflow: auto; box-sizing: border-box;
  background: #16181d; color: #f1f1f1; border-radius: 12px; padding: 12px 18px 16px;
  font-size: 14px; line-height: 1.5; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}
#${ROOT_ID} .yve-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
#${ROOT_ID} .yve-title { font-weight: 700; font-size: 16px; }
#${ROOT_ID} .yve-close {
  background: none; border: 0; color: #aaa; font-size: 22px; line-height: 1; cursor: pointer; padding: 2px 6px;
}
#${ROOT_ID} p { margin: 6px 0; }
#${ROOT_ID} .yve-note { font-size: 12px; color: #9aa0a6; }
#${ROOT_ID} .yve-code {
  font: 700 18px ui-monospace, Menlo, Consolas, monospace; letter-spacing: 1px; color: #ffd866;
  user-select: all; margin: 4px 0;
}
#${ROOT_ID} .yve-link { font-size: 12px; color: #8ab4f8; word-break: break-all; user-select: all; }
#${ROOT_ID} .yve-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
#${ROOT_ID} input {
  flex: 1 1 220px; font: 15px ui-monospace, Menlo, Consolas, monospace; color: #eee; background: #0e0f12;
  border: 2px solid #3a3e47; border-radius: 6px; padding: 5px 8px;
}
#${ROOT_ID} button.yve-btn {
  font: inherit; font-weight: 700; color: #eee; background: #2a2d34; border: 0; border-radius: 6px;
  padding: 6px 12px; cursor: pointer;
}
#${ROOT_ID} button.yve-btn.is-primary { color: #16181d; background: #ffd866; }
#${ROOT_ID} .yve-status { min-height: 1.5em; font-size: 13px; color: #9aa0a6; }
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

function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = el("button", primary ? "yve-btn is-primary" : "yve-btn", text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function describeSyncedAt(syncedAt: number | null): string {
  if (!syncedAt) return "まだ同期していません";
  return `最後の同期：${new Date(syncedAt).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function showSyncPanel(container: HTMLElement): void {
  document.getElementById(ROOT_ID)?.remove();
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
  const close = () => root.remove();

  const head = el("div", "yve-head");
  head.append(el("div", "yve-title", "端末の同期"));
  const closeButton = el("button", "yve-close", "×");
  closeButton.type = "button";
  closeButton.title = "閉じる（Esc）";
  closeButton.addEventListener("click", close);
  head.append(closeButton);
  const body = el("div");
  const status = el("div", "yve-status");
  card.append(head, body, status);

  const runSync = async () => {
    status.textContent = "同期しています…";
    const ok = await syncNow();
    status.textContent = ok ? "同期しました" : "同期できませんでした。時間をおいてもう一度試してください";
    render();
  };

  const render = () => {
    const { code, syncedAt } = currentSyncSettings();
    body.replaceChildren();
    if (code) {
      body.append(
        el("p", undefined, "同期コード（同じコードを入れた端末どうしで、覚えた単語の記録を共有します）"),
        el("div", "yve-code", formatSyncCode(code)),
        el("p", "yve-note", "iPhone では、次のリンクを Safari で開くとコードが入ります。"),
        el("div", "yve-link", syncLink(code)),
      );
      const row = el("div", "yve-row");
      row.append(
        button("今すぐ同期", () => void runSync(), true),
        button("同期をやめる", () => {
          void setSyncCode(null).then(() => {
            status.textContent = "この端末の同期をやめました（記録はこの端末に残ります）";
            render();
          });
        }),
      );
      body.append(row, el("p", "yve-note", describeSyncedAt(syncedAt)));
    } else {
      body.append(
        el("p", undefined, "PC と iPhone などで、覚えた単語の記録を共有できます。最初の端末でコードを作り、もう一方の端末に入れてください。"),
      );
      const createRow = el("div", "yve-row");
      createRow.append(
        button(
          "この端末でコードを作る",
          () => {
            void setSyncCode(generateSyncCode(randomBytes)).then(runSync);
          },
          true,
        ),
      );
      const input = el("input");
      input.placeholder = "XXXX-XXXX-XXXX-XXXX-XXXX";
      input.autocomplete = "off";
      input.spellcheck = false;
      const joinRow = el("div", "yve-row");
      const join = () => {
        const entered = normalizeSyncCode(input.value);
        if (!entered) {
          status.textContent = "コードの形が違います（4文字×5組、20文字）";
          return;
        }
        void setSyncCode(entered).then(runSync);
      };
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") join();
      });
      joinRow.append(input, button("このコードでつなぐ", join));
      body.append(createRow, el("p", "yve-note", "別の端末で作ったコードがあるなら："), joinRow);
    }
    body.append(
      el("p", "yve-note", "送るのは単語ごとの正解・誤答の回数だけです。コードを知っている人は記録を読み書きできるので、人に見せないでください。"),
    );
  };

  // 入力中のキーを YouTube のショートカット（k で一時停止など）や視聴後テストの数字キーに渡さない
  for (const type of ["keydown", "keyup", "keypress"] as const) {
    card.addEventListener(type, (event) => {
      if (type === "keydown" && (event as KeyboardEvent).key === "Escape") close();
      event.stopPropagation();
    });
  }

  render();
  container.appendChild(root);
}

export function closeSyncPanel(): void {
  document.getElementById(ROOT_ID)?.remove();
}

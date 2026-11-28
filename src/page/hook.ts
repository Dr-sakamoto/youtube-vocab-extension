/**
 * ページ側（MAIN world）で動くスクリプト。
 *
 * YouTube プレイヤーが字幕（/api/timedtext）を読み込む通信の応答を複製し、
 * 拡張機能側のコンテンツスクリプトへ postMessage で渡す。自分では一切通信しない。
 * プレイヤーの通信を書き換えたり止めたりもしない（応答は複製を読むだけ）。
 */
import { isTimedTextUrl } from "../lib/captions";
import { MESSAGE_SOURCE, type CaptionsMessage } from "../lib/messages";

function forward(url: string, body: string) {
  const message: CaptionsMessage = { source: MESSAGE_SOURCE, type: "captions", url, body };
  window.postMessage(message, window.location.origin);
}

const originalFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>) {
  const response = await originalFetch.apply(this, args);
  try {
    const input = args[0];
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (isTimedTextUrl(url) && response.ok) {
      response
        .clone()
        .text()
        .then((body) => forward(url, body))
        .catch(() => {});
    }
  } catch {
    // 横取りの失敗でプレイヤーを巻き込まない
  }
  return response;
};

const originalOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (
  this: XMLHttpRequest,
  method: string,
  url: string | URL,
  ...rest: unknown[]
) {
  try {
    const href = typeof url === "string" ? url : url.href;
    if (isTimedTextUrl(href)) {
      this.addEventListener("load", () => {
        try {
          if (this.status >= 200 && this.status < 300 && typeof this.responseText === "string") {
            forward(href, this.responseText);
          }
        } catch {
          // responseType が text 以外なら読めない。黙って諦める
        }
      });
    }
  } catch {
    // 同上
  }
  return (originalOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
} as typeof XMLHttpRequest.prototype.open;

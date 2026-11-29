/**
 * 字幕の上書き表示。YouTube 標準の字幕は隠し、同じ位置に
 * 「未定着の語にだけ訳を添えた字幕」を出す。
 *
 * 訳を添える語は、英単語に色付きの四角いマーカーを引き、その真上に訳を
 * 詰めたラベルで中央寄せに置く。ルビ（<ruby>）だと短い訳が長い英単語の幅いっぱいに
 * 引き伸ばされ（circumstances の上の「状　　況」）、読みにくかったため。
 *
 * 視聴の流れを切らないことを優先し、クリックや一時停止を求める要素は置かない。
 */
import { glossOf, type Segment, type VocabEntry } from "../lib/dictionary";

const ROOT_ID = "yve-overlay";
const STYLE_ID = "yve-style";

const CSS = `
#movie_player.yve-active .ytp-caption-window-container,
#movie_player.yve-active .caption-window { display: none !important; }
#${ROOT_ID} {
  position: absolute; left: 0; right: 0; bottom: 12%;
  display: flex; justify-content: center; pointer-events: none; z-index: 40;
}
#${ROOT_ID} .yve-line {
  max-width: 80%; padding: 0.15em 0.5em 0.25em; border-radius: 6px;
  background: rgba(8, 8, 8, 0.78); color: #fff; text-align: center;
  font-size: clamp(16px, 2.4vw, 32px); line-height: 1.4;
  font-family: "YouTube Noto", Roboto, Arial, "Hiragino Sans", "Yu Gothic UI", sans-serif;
}
#${ROOT_ID} .yve-gloss {
  display: inline-flex; flex-direction: column; align-items: center;
  vertical-align: bottom; margin: 0 0.05em;
}
#${ROOT_ID} .yve-ja {
  font-size: 0.5em; line-height: 1.25; font-weight: 700; letter-spacing: 0;
  white-space: nowrap; color: #1b1b1b; background: #ffd866;
  padding: 0.05em 0.4em; border-radius: 0.35em; margin-bottom: 0.12em;
}
#${ROOT_ID} .yve-en {
  line-height: 1.4; padding: 0 0.12em; border-radius: 0.2em;
  background: rgba(255, 216, 102, 0.2); box-shadow: inset 0 -0.1em 0 #ffd866;
}
`;

export function ensureOverlay(player: HTMLElement): HTMLElement {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  let root = player.querySelector<HTMLElement>(`#${ROOT_ID}`);
  if (!root) {
    root = document.createElement("div");
    root.id = ROOT_ID;
    player.appendChild(root);
  }
  player.classList.add("yve-active");
  return root;
}

export function removeOverlay(player: HTMLElement | null): void {
  player?.classList.remove("yve-active");
  player?.querySelector(`#${ROOT_ID}`)?.remove();
}

/**
 * 1行を描画する。訳を出すかは呼び出し側の判断（showGloss）に任せる。
 * 字幕は外部の文字列なので innerHTML は使わず textContent で組み立てる。
 */
export function renderLine(
  root: HTMLElement,
  segments: Segment[] | null,
  showGloss: (entry: VocabEntry) => boolean,
): void {
  root.replaceChildren();
  if (!segments || segments.length === 0) return;
  const line = document.createElement("div");
  line.className = "yve-line";
  for (const segment of segments) {
    if (segment.entry && showGloss(segment.entry)) {
      const word = document.createElement("span");
      word.className = "yve-gloss";
      const ja = document.createElement("span");
      ja.className = "yve-ja";
      ja.textContent = glossOf(segment.entry);
      const en = document.createElement("span");
      en.className = "yve-en";
      en.textContent = segment.text;
      word.append(ja, en);
      line.appendChild(word);
    } else {
      line.append(segment.text);
    }
  }
  root.appendChild(line);
}

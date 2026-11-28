/**
 * Tampermonkey 版の保存先：youtube.com の localStorage。
 * 値は JSON にして `yve:` で始まるキーに入れる（YouTube 自身のキーと混ざらないように）。
 * 読み書きに失敗しても（容量超過・プライベートウィンドウ）視聴は邪魔しない。
 */
import type { StorageBackend } from "./types";

const PREFIX = "yve:";

export const backend: StorageBackend = {
  async get(keys) {
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        if (raw !== null) out[key] = JSON.parse(raw);
      } catch {
        // 壊れた値は無かったことにする
      }
    }
    return out;
  },
  async set(values) {
    for (const [key, value] of Object.entries(values)) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
      } catch {
        // 保存できなくても再生は続ける
      }
    }
  },
  onChanged(key, listener) {
    window.addEventListener("storage", (event) => {
      if (event.key !== PREFIX + key) return;
      try {
        listener(event.newValue === null ? undefined : JSON.parse(event.newValue));
      } catch {
        // 同上
      }
    });
  },
};

/**
 * 保存先の差し替え口。Chrome 拡張機能では chrome.storage.local、
 * Tampermonkey 版では youtube.com の localStorage を使う（scripts/build.mjs が選ぶ）。
 */
export interface StorageBackend {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
  /** 他のタブなどで key が書き換わったときに呼ぶ */
  onChanged(key: string, listener: (value: unknown) => void): void;
}

import type { StorageBackend } from "./types";

export const backend: StorageBackend = {
  async get(keys) {
    return chrome.storage.local.get(keys);
  },
  async set(values) {
    await chrome.storage.local.set(values);
  },
  onChanged(key, listener) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[key]) listener(changes[key].newValue);
    });
  },
};

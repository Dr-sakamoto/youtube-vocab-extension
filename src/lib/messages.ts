/** ページ側フック → コンテンツスクリプト間のメッセージ */

export const MESSAGE_SOURCE = "yve-hook";

export interface CaptionsMessage {
  source: typeof MESSAGE_SOURCE;
  type: "captions";
  url: string;
  body: string;
}

/** ページ上の他のスクリプトの postMessage と取り違えないための判定 */
export function isCaptionsMessage(data: unknown): data is CaptionsMessage {
  if (!data || typeof data !== "object") return false;
  const m = data as Record<string, unknown>;
  return (
    m.source === MESSAGE_SOURCE &&
    m.type === "captions" &&
    typeof m.url === "string" &&
    typeof m.body === "string"
  );
}

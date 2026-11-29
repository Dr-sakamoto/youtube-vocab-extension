/**
 * XMLHttpRequest の応答を文字列で読む。読めない形なら null。
 *
 * プレイヤーが応答の受け取り方（responseType）を変えても字幕を拾えるよう、
 * 文字列・JSON・バイト列のどれでも受け付ける。
 */
export function readResponseBody(xhr: {
  responseType: string;
  response: unknown;
  responseText?: string;
}): string | null {
  switch (xhr.responseType) {
    case "":
    case "text":
      return typeof xhr.responseText === "string" ? xhr.responseText : null;
    case "json":
      return xhr.response == null ? null : JSON.stringify(xhr.response);
    case "arraybuffer":
      return xhr.response instanceof ArrayBuffer
        ? new TextDecoder().decode(xhr.response)
        : null;
    default:
      return null;
  }
}

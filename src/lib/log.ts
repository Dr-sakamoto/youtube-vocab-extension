/**
 * 動作の記録。開発者ツールのコンソールに「[YouTube Vocab]」付きで出す。
 * どこまで進んで止まったかを利用者の画面から確かめるためのもので、
 * 字幕の本文は出さない（件数や言語だけ）。
 */
export function log(message: string, detail?: Record<string, unknown>): void {
  try {
    if (detail) console.info("[YouTube Vocab]", message, detail);
    else console.info("[YouTube Vocab]", message);
  } catch {
    // console が無くても止まらない
  }
}

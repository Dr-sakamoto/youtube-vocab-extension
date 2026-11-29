/**
 * 文脈訳（vocab-app の /api/gloss）に送る字幕の行の選び方。
 *
 * 訳を添える語を含む行だけを送る（字幕の全文は送らない）。今の再生位置に近い行から
 * 順に送り、先に表示される行から AI の訳に差し替わるようにする。
 * 頼み済みの行（skip）は除くので、1回送るたびに作り直せば、シークした先が優先される。
 */
import type { Segment, VocabEntry } from "./dictionary";

export interface GlossRequestLine {
  cueIndex: number;
  text: string;
  /** 訳を頼む語（字幕に出た形） */
  words: string[];
  /** words[j] が segments の何番目か */
  segIndexes: number[];
}

/** vocab-app の /api/gloss の上限に合わせる */
export const BATCH_LINES = 25;
export const MAX_WORDS_PER_LINE = 12;
export const MAX_LINE_LENGTH = 300;

export function buildGlossBatches(
  lines: { text: string; segments: Segment[] }[],
  startIndex: number,
  wants: (entry: VocabEntry) => boolean,
  skip: ReadonlySet<number> = new Set(),
): GlossRequestLine[][] {
  const start = Math.min(Math.max(0, startIndex), lines.length);
  const order = [
    ...Array.from({ length: lines.length - start }, (_, i) => start + i),
    ...Array.from({ length: start }, (_, i) => i),
  ];
  const requests: GlossRequestLine[] = [];
  for (const cueIndex of order) {
    if (skip.has(cueIndex)) continue;
    const { text, segments } = lines[cueIndex];
    if (text.length > MAX_LINE_LENGTH) continue;
    const words: string[] = [];
    const segIndexes: number[] = [];
    segments.forEach((seg, i) => {
      if (seg.entry && wants(seg.entry) && words.length < MAX_WORDS_PER_LINE) {
        words.push(seg.text);
        segIndexes.push(i);
      }
    });
    if (words.length > 0) requests.push({ cueIndex, text, words, segIndexes });
  }
  const batches: GlossRequestLine[][] = [];
  for (let i = 0; i < requests.length; i += BATCH_LINES) {
    batches.push(requests.slice(i, i + BATCH_LINES));
  }
  return batches;
}

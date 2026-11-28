// vocab-app の語彙データ（lib/vocab）を拡張機能用の辞書 data/vocab.json に書き出す。
//
// 単語IDは vocab-app と同じ `target:品詞` 形式のまま持つ。Supabase の
// word_stats.word_id と同じキーなので、将来クラウドの習得度をそのまま引ける。
//
// 使い方: npm run import-vocab -- [vocab-app のパス]（既定は ../vocab-app）
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const vocabAppDir = path.resolve(process.argv[2] ?? "../vocab-app");
const indexPath = path.join(vocabAppDir, "lib/vocab/index.ts");
const { VOCAB_ITEMS } = await import(pathToFileURL(indexPath).href);

const entries = VOCAB_ITEMS.map((item) => ({
  id: item.id,
  target: item.target,
  answers: item.answers,
}));

const out = path.resolve("data/vocab.json");
await writeFile(out, JSON.stringify(entries) + "\n");
console.log(`${entries.length} 語を ${path.relative(process.cwd(), out)} に書き出しました`);

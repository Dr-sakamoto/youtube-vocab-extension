# youtube-vocab-extension

YouTube の英語字幕に、**まだ覚えていない単語だけ**日本語訳を添える Chrome 拡張機能。
見るほど訳が減っていき、最終的に英語字幕だけで理解できる状態を目指す。

> 英語を勉強するために YouTube を見るのではなく、YouTube を楽しんでいたら英語が身につく。

姉妹アプリ [vocab-app](https://github.com/Dr-sakamoto/vocab-app)（記述式・AI判定の単語暗記）と
語彙データ・習得度の判定基準を共有する。

## いまできること（v0.1）

- 英語字幕の未定着語に、日本語訳をルビで添える（YouTube 標準の字幕と差し替え）
- 句動詞（`take in` など）と規則的な語形変化（`alleviated` → `alleviate`）を照合
- 定着した語は訳を出さない（判定は vocab-app と同じ：正解2回以上・誤答1回につき正解2回）
- 字幕で出会った語を記録し、見終えた動画を「視聴後テスト待ち」として保存
- 視聴後テストの出題選び（今回の動画 5〜6問 ＋ 復習 2〜3問）のロジック

まだ無いもの：視聴後テストの画面、vocab-app との習得度同期、辞書に無い語の訳（AI訳）。
→ [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) のロードマップ

## 使い方

```sh
npm install
npm run build      # dist/ に拡張機能を組み立てる
npm test
```

1. `chrome://extensions` → デベロッパーモード → 「パッケージ化されていない拡張機能を読み込む」で `dist/` を選ぶ
2. YouTube で英語字幕（CC）をオンにする

字幕は自分では取りに行かず、プレイヤーが読み込んだ字幕を読む。**CC をオンにしないと何も表示されない。**

## 辞書の更新

辞書（`data/vocab.json`）は vocab-app の語彙データから生成する。単語IDは vocab-app と同じ。

```sh
npm run import-vocab -- ../vocab-app
```

# youtube-vocab-extension

YouTube の英語字幕に、**まだ覚えていない単語だけ**日本語訳を添える Chrome 拡張機能。
見るほど訳が減っていき、最終的に英語字幕だけで理解できる状態を目指す。

> 英語を勉強するために YouTube を見るのではなく、YouTube を楽しんでいたら英語が身につく。

姉妹アプリ [vocab-app](https://github.com/Dr-sakamoto/vocab-app)（記述式・AI判定の単語暗記）と
語彙データ・習得度の判定基準を共有する。

## いまできること（v0.1）

- 英語字幕がある動画を開くと、英語字幕（CC）を自動でオンにする
- 英語字幕の未定着語に、日本語訳をルビで添える（YouTube 標準の字幕と差し替え）
- 句動詞（`take in` など）と規則的な語形変化（`alleviated` → `alleviate`）を照合
- 定着した語は訳を出さない（判定は vocab-app と同じ：正解2回以上・誤答1回につき正解2回）
- 字幕で出会った語を記録し、見終えた動画を「視聴後テスト待ち」として保存
- 視聴後テストの出題選び（今回の動画 5〜6問 ＋ 復習 2〜3問）のロジック

まだ無いもの：視聴後テストの画面、vocab-app との習得度同期、辞書に無い語の訳（AI訳）。
→ [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) のロードマップ

## 使い方（入れる・更新する）

main にマージされるたびに、GitHub Actions がビルド済みの拡張機能を **`dist` ブランチ** に置く。
`dist` ブランチの中身がそのまま Chrome に読み込めるフォルダになっている。

### 最初の1回

1. [GitHub Desktop](https://desktop.github.com/) を入れて、GitHub アカウントでログインする
2. 「File → Clone repository」で `Dr-sakamoto/youtube-vocab-extension` を手元に取り込む
3. 上部の「Current branch」で **`dist`** に切り替える
4. Chrome で `chrome://extensions` を開き、右上の「デベロッパーモード」をオン
5. 「パッケージ化されていない拡張機能を読み込む」で、2 で取り込んだフォルダを選ぶ

### 更新のたび

1. GitHub Desktop で「Fetch origin」→「Pull origin」
2. Chrome を再起動する（または `chrome://extensions` でこの拡張機能の ↻ を押す）

`chrome://extensions` に出る版の末尾（`0.1.0.12` の `12`）がビルド番号。増えていれば更新が届いている。

### 使い方

YouTube で英語字幕のある動画を開くだけ（字幕は自動でオンになる）。

字幕の自動オンは1つの動画につき1回だけ。オンにしたあと CC を消せば、その動画では点け直さない。
すでに別の言語の字幕を選んでいる場合も触らない。

### 開発

```sh
npm install
npm run build      # dist/ に拡張機能を組み立てる
npm test
npm run typecheck
```

## 辞書の更新

辞書（`data/vocab.json`）は vocab-app の語彙データから生成する。単語IDは vocab-app と同じ。

```sh
npm run import-vocab -- ../vocab-app
```

# youtube-vocab-extension

YouTube の英語字幕に、**まだ覚えていない単語だけ**日本語訳を添える Chrome 拡張機能。
見るほど訳が減っていき、最終的に英語字幕だけで理解できる状態を目指す。

> 英語を勉強するために YouTube を見るのではなく、YouTube を楽しんでいたら英語が身につく。

姉妹アプリ [vocab-app](https://github.com/Dr-sakamoto/vocab-app)（記述式・AI判定の単語暗記）と
語彙データ・習得度の判定基準を共有する。

## いまできること（v0.1）

- 英語字幕がある動画を開くと、英語字幕（CC）を自動でオンにする
- 英語字幕の未定着語に、日本語訳を添える（YouTube 標準の字幕と差し替え）
- vocab-app の語彙に無い語も、一般の英和辞書（約3.9万語）で訳す。字幕での頻度が上位3,000位までの易しい語には訳を出さない
  （vocab-app の語彙でも同じ。活用した形がよく出る語（miles など）も易しい語とみなす。短縮形・文中の大文字の語（人名など）は一般の辞書で引かない）
- 句動詞（`take in` など）と規則的な語形変化（`alleviated` → `alleviate`）を照合
- 定着した語は訳を出さない（判定は vocab-app と同じ：正解2回以上・誤答1回につき正解2回）
- 字幕で出会った語を記録し、動画を最後まで見たら8問の視聴後テスト（4択）を出す
  - プレイヤー下のボタン列の「テスト」で、途中でもいつでも開ける（再生は一時停止する）
  - 今回の動画の語 5〜6問 ＋ 復習 2〜3問。1〜4 のキーかクリックで答えると、その場で ◯✕ と正解が出て次へ進む
  - 習慣にしてもらうことを優先して4択にしている（記述式で思い出す練習は vocab-app が担う）
  - 誤答は正解と同じ種類（動詞らしい・形容詞らしい・名詞らしい）の訳から選ぶ。結果は習得度に反映し、次の字幕の訳に効く
- 字幕の訳は、まず辞書の訳を出し、vocab-app の AI が文脈に合わせた訳を返したら差し替える（訳を添える語を含む行だけを送る）

- **端末の同期**：同期コードを合言葉に、PC と iPhone などで覚えた単語の記録を共有する（ログイン不要）
  - 視聴後テストの右上の「同期」→「この端末でコードを作る」。表示されたリンクを iPhone の Safari で開けばコードが入る
  - 同期するのは、ページを開いたとき・視聴後テストを閉じたときだけ（再生中は通信しない）。送るのは語ごとの正誤の回数だけ
  - 同じ語を両方の端末で答えていたら、最後に答えたほうの記録を残す

まだ無いもの：vocab-app 本体（単語暗記アプリ）との習得度の共有、初回のレベル判定。
→ [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) のロードマップ

## 入れ方（Tampermonkey 版・おすすめ）

一度入れれば、更新は自動で届く（Tampermonkey が1日1回確認する）。

1. Chrome ウェブストアから [Tampermonkey](https://chromewebstore.google.com/detail/dhdgffkkebhmkfjojejmpbldmpobfkfo) を追加する
2. `chrome://extensions` → Tampermonkey の「詳細」→ **「ユーザー スクリプトを許可する」をオン**
   （古い Chrome でこの項目が無ければ、右上の「デベロッパーモード」をオン）
3. 次のリンクを開き、Tampermonkey の画面で「インストール」を押す
   https://raw.githubusercontent.com/Dr-sakamoto/youtube-vocab-extension/dist/youtube-vocab.user.js

すぐに更新したいときは、Tampermonkey のメニュー →「ユーザースクリプトの更新を確認」。

> 配布ファイルは main にマージされるたびに GitHub Actions が組み立てて `dist` ブランチに置く。
> 上のリンクから読めるよう、このリポジトリは公開にしておく必要がある。

### iPhone で使う（Safari・試験的）

Safari 用のユーザースクリプト実行アプリを入れれば、同じスクリプトがスマホ版の YouTube（m.youtube.com）でも動く。
YouTube アプリの中では動かない（Safari で開く）。

1. App Store から **Tampermonkey**（または無料の **Userscripts**）を入れる
2. 設定アプリ → Safari → 機能拡張 で、入れたアプリをオンにし、`youtube.com` での実行を許可する
3. Safari で上の配布リンクを開き、インストールする
4. Safari で m.youtube.com の動画を開き、字幕（CC）をオンにする

スマホ版の画面には PC 版のボタン列が無いので、「テスト」ボタンは出ない。視聴後テストは動画を最後まで見たときに出る。
スマホ版の作りが違って字幕を読めなかった場合は、何もせず YouTube 標準の字幕のままになる。

### Chrome 拡張機能として入れる（開発用）

`npm run build` した `dist/` を `chrome://extensions` →「パッケージ化されていない拡張機能を読み込む」で選ぶ。
更新は自動では届かない（ビルドし直して ↻）。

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

## 辞書データの出典とライセンス

| ファイル | 中身 | 出典 | ライセンス |
|---|---|---|---|
| `data/vocab.json` | 学習の対象語（3,434語）と訳 | [vocab-app](https://github.com/Dr-sakamoto/vocab-app) | vocab-app に準じる |
| `data/general.json`・`data/forms.json` | 一般語の短い訳と、字幕での頻度順位（forms は活用した形の順位） | 訳：[EJDict](https://github.com/kujirahand/EJDict)（CC0）<br>頻度：[FrequencyWords](https://github.com/hermitdave/FrequencyWords) 2018 en_50k（OpenSubtitles） | **CC BY-SA 4.0**（頻度データの継承） |

`data/general.json`・`data/forms.json` は `npm run import-dictionary` で作り直せる。

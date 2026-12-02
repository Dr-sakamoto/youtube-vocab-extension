# 設計

## 字幕の取得：プレイヤーの通信を読む

```
[YouTube プレイヤー] --(/api/timedtext, fmt=json3)--> 応答
        │ 複製を読むだけ（src/page/hook.ts, MAIN world）
        ▼ window.postMessage
[コンテンツスクリプト] src/content/main.ts
   ├─ parseJson3 → 字幕行（src/lib/captions.ts）
   ├─ annotateLine → 辞書照合（src/lib/dictionary.ts）
   ├─ shouldGloss → 訳を出すか（src/lib/mastery.ts）
   └─ recordEncounter → 出会った語（src/lib/encounters.ts）
```

- 英語字幕は `src/page/autoCaptions.ts` が自動でオンにする（プレイヤー要素の関数で英語トラックを選ぶだけ）。
  文書化されていない関数なので、無ければ何もしない。利用者が CC を押せば従来どおり動く。
- 自分では YouTube に一切リクエストしない。サーバー側から取りに行く方式（IP遮断・
  トークン要求のいたちごっこ）を避け、YouTube 自身が使う経路に乗る。
- 仕様変更で壊れうるのは **形式解析（`parseJson3`）とURL判定（`isTimedTextUrl`）だけ**。
  ここはテストで固定してある。壊れたら標準字幕のまま何もしない（視聴を邪魔しない）。
- 字幕は保存しない。保存するのは語のIDと回数だけ（制作者の著作物を再配布しない）。
- 文脈訳のため、訳を添える語を含む行だけを vocab-app の `/api/gloss` に送る（サーバーも保存しない）。
  視聴後テストで端末内の採点が通らなかった回答は vocab-app の `/api/check`（AI 採点）に送る。
  どちらも失敗したら辞書の訳・端末内の採点のまま続ける。

## 習得度とデータの持ち方

| データ | 中身 | 保存先（いま） | 保存先（予定） |
|---|---|---|---|
| `wordStats` | 語ごとの正解・誤答・連続正解・最終解答時刻 | chrome.storage.local | Supabase `word_stats`（vocab-app と共有） |
| `encounters` | 語ごとの字幕で出会った回数・動画 | chrome.storage.local | Supabase の新テーブル |
| `glossCache` | AI の文脈訳（行の開始時刻・区間の番号・語の表記・訳。字幕の文は持たない）。直近30トラック | localStorage / chrome.storage.local | 同左 |
| `pendingSessions` | 視聴後テスト待ちの動画と、そこで出会った語 | chrome.storage.local | 同上 |

`wordStats` は vocab-app の `WordStat` と同じ形・同じキー（`target:品詞`）にしてある。

### 端末間の同期（同期コード）

`wordStats` だけを、vocab-app の `/api/sync`（Supabase `extension_sync`）を置き場にして端末どうしで共有する。
ログインの代わりに、端末が作る 20 文字の **同期コード**（約100ビットの乱数）を合言葉にする。
サーバーはコードの SHA-256 だけを持つ。

- 同期は、ページを開いたとき・視聴後テストを閉じたとき・同期の画面で押したときだけ行う（再生中は通信しない）
- 送った記録と置き場の記録を語ごとに合わせ、結果を端末の今の記録ともう一度合わせる。
  合わせ方は「最後に解答したのが新しいほうを残す」（`src/lib/sync.ts`。vocab-app の `lib/extensionSync.ts` と揃える）
- `encounters`・`pendingSessions`・`glossCache` は端末ごとのまま（出会った語は動画を見た端末の出題にだけ使う）
- iPhone では、PC の同期の画面に出る `https://m.youtube.com/#yve-sync=コード` を開けばコードが入る
「出会った」ことは「覚えた」ことにしない。訳を消す判断は解答の正誤（`wordStats`）だけで決める。

## ロードマップ（1PR＝1つずつ）

1. **視聴後テストの画面**：`pendingSessions` から `planQuiz` で8問を選び、記述式で出す。
   採点は vocab-app の判定（完全一致 → AI判定）を API として呼ぶ。拡張機能に AI のキーは置かない。
2. **vocab-app 側に採点 API を足す**（vocab-app リポジトリの PR）：Supabase のログインで認証し、
   判定結果を `word_stats` に書く。
3. **習得度の同期**：拡張機能から Supabase にログインし、`word_stats` を読んで字幕に反映。
4. **辞書に無い語の訳**：頻度順位で「易しすぎる語」を除いたうえで、文脈ごと AI に訳させる。
5. **初回の語彙サイズ推定**：最初から全部に訳が付く／全部消える状態を避ける。

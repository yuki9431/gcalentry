# gcalentry

LINE Bot にシフトテキストを送ると、自動で Google Calendar にイベントを登録する GAS (Google Apps Script) ツール。

## フロー

```
スマホ: シフトテキストを LINE Bot のトークに送信（転送 or 貼り付け）
  ↓
GAS: Webhook (doPost) で受信 → パース → 「受け付けました」と返信
  ↓
GAS: Google Calendar に登録（失敗したときだけ LINE に通知）
```

## 対応フォーマット

```
今月のシフトは
03/01 (日) 11:15-20:15
03/02 (月) 08:45-20:15
03/04 (水) 法定休
03/05 (木) シフト休
... です
```

- `MM/DD (曜日) HH:MM-HH:MM` → 勤務イベントとして登録
- `MM/DD (曜日) 法定休` / `シフト休` / その他（有休など） → 登録しない（その日の既存の勤務予定は削除）
- 前後のノイズ（「今月のシフトは」「です」等）は自動で無視
- 年は省略可能（現在の年を補完。月が過去なら翌年と判定）

## ファイル構成

```
gas/
├── config.gs    # 設定値の管理
├── parser.gs    # シフトテキストのパーサー
├── main.gs      # カレンダー登録 + ユーティリティ
├── line.gs      # LINE Webhook の受信と返信
└── appsscript.json  # GAS マニフェスト（タイムゾーン・ウェブアプリ設定）
test/
└── test.js      # GAS API をスタブ化したテスト（make test）
Makefile         # make test / make deploy
package.json / package-lock.json / .npmrc  # clasp を digest 固定で入れる（make deploy）
CLAUDE.md        # 検証コマンドの定義
```

### config.gs — 設定値の管理

`getConfig()` 関数で GAS のスクリプトプロパティから設定を読み込む。
コードに秘密情報を含めず、プロパティ経由で管理する。

### parser.gs — シフトテキストのパース

- `parseShiftText()`: テキストを1行ずつ正規表現でマッチし、勤務 / 休み / その他を判定して配列で返す
- `inferYear()`: テキスト内の月と現在月を比較して年を推定

### main.gs — カレンダー登録 + ユーティリティ

| 関数 | 用途 |
|---|---|
| `registerEventsWithLock()` | `registerEvents()` を排他ロック付きで実行 |
| `registerEvents()` | 対象日の既存勤務を削除し、勤務のみカレンダーに登録 |
| `deleteEventsByTitle()` | 指定タイトルの旧イベントを一括削除 |
| `setProperties()` | スクリプトプロパティの一括設定 |

### line.gs — LINE Webhook

| 関数 | 用途 |
|---|---|
| `doPost()` | LINE からの Webhook を受信 |
| `handleLineEvent()` | 許可ユーザーの 1 対 1 トークだけ処理。受付を reply し、登録失敗時のみ push |
| `sendLineMessage()` | reply / push API で送信。失敗はログに残す |
| `checkLineToken()` | アクセストークンの有効性を確認（エディタから手動実行。200 なら有効） |

## セットアップ

### 1. GAS プロジェクトと clasp の準備

1. [script.google.com](https://script.google.com) で「新しいプロジェクト」を作成し、名前を `gcalentry` にする
2. 「プロジェクトの設定」→ スクリプト ID をコピー
3. [Apps Script の設定](https://script.google.com/home/usersettings)で「Google Apps Script API」をオン
4. Node.js 22 以上を入れ、リポジトリ直下で以下を実行

```sh
npm ci                         # package-lock.json の integrity と一致する clasp だけを入れる
./node_modules/.bin/clasp login
echo '{"scriptId":"<スクリプトID>","rootDir":"gas"}' > .clasp.json
./node_modules/.bin/clasp push --force
```

`clasp push` は GAS 側のファイルを丸ごと置き換える（エディタで足したファイルは消える）。
`.clasp.json` と `~/.clasprc.json`（clasp の認証情報）はコミットしない。

### 2. LINE の情報を取得

[LINE Developers](https://developers.line.biz/console/) の Messaging API チャネルで以下を控える。

- 「Messaging API設定」→ チャネルアクセストークン（長期）を発行
- 「チャネル基本設定」→ あなたのユーザーID（`U` で始まる文字列）

### 3. スクリプトプロパティの設定

GAS エディタ → 「プロジェクトの設定」→「スクリプト プロパティ」で以下を設定:

| プロパティ | 説明 | 必須 |
|---|---|---|
| `WORK_TITLE` | 勤務イベントのタイトル | はい |
| `LINE_CHANNEL_ACCESS_TOKEN` | LINE チャネルアクセストークン（長期） | はい |
| `LINE_ALLOWED_USER_ID` | 登録を許可する LINE ユーザーID。カンマ区切りで複数可（例: `Uaaa,Ubbb`） | はい |
| `CALENDAR_ID` | カレンダー ID（デフォルト: `primary`） | いいえ |

### 4. ウェブアプリとして初回デプロイ

1. GAS エディタ →「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
   - 次のユーザーとして実行: 自分 / アクセスできるユーザー: 全員
2. 「アクセスを承認」を求められたら → Google アカウントを選択 → 「詳細」→「gcalentry（安全ではないページ）に移動」→「許可」
3. 表示されたデプロイ ID を `.deploy.env` に保存する（コミットしない）: `echo 'DEPLOYMENT_ID=<デプロイID>' > .deploy.env`
4. ウェブアプリ URL を LINE Developers の「Messaging API設定」で Webhook URL に貼り付け、「Webhookの利用」をオン
5. LINE Official Account Manager の応答設定で「応答メッセージ」をオフ（自動返信と二重にならないように）
6. Bot を友だち追加し、シフトテキストを送って返信が来ることを確認

注意:
- GAS はリクエストヘッダを読めないため LINE の署名検証ができない。代わりに `LINE_ALLOWED_USER_ID` 以外からのメッセージは無視する（未設定なら全員無視）。Webhook URL は他人に教えないこと
- Webhook の「検証」ボタンは GAS のリダイレクト仕様でエラー表示になることがある。実際にメッセージを送って動作を確認する
- 同じ理由で LINE からは応答失敗に見えるため、「Webhookの再送」はオフのままにする（オンだと同じメッセージが繰り返し処理される）
- デプロイ ID は Webhook URL の一部なので `.deploy.env` ごと秘密として扱う

### 旧バージョン（Drive 経由）からの移行

1. GAS エディタ左の「トリガー」から `main` の時間主導トリガーを削除（残すと `main` が見つからず5分おきにエラーになる）
2. スクリプトプロパティの `SHIFT_FOLDER_ID` と `lastProcessedTime` を削除
3. プロジェクトは新規作成せず、既存のスクリプト ID で上の「1」の 2 以降〜「4」を実施（外部リクエストの権限が追加で必要になるため、承認を求められたら許可する）
4. 不要になった Drive の `shift.txt` は削除してよい

## 使い方

1. シフトテキストを LINE Bot のトークに送信
2. 「受け付けました」と返信が来て、数十秒後にカレンダーに反映される（失敗時は「登録に失敗しました」と届く）

### ほかの人にも送ってもらう

登録先は常にこのカレンダー。送信者を増やすには ID を許可リストに足す。

1. 相手に Bot を友だち追加してもらい、何か1通送ってもらう（この時点では無視される）
2. GAS エディタの「実行数」→ 最新の `doPost` のログに出る「許可されていないユーザーのメッセージを無視しました: U...」の `U...` を控える
3. スクリプトプロパティ `LINE_ALLOWED_USER_ID` にカンマ区切りで追加（例: `U自分,U相手`）。再デプロイは不要

## 便利な関数

### イベントの再登録

タイトルや設定を変更して再登録する場合:

1. `deleteEventsByTitle` の `titles` 配列に旧タイトルを指定して実行（旧イベント削除）
2. シフトテキストを LINE で送り直す

### iPhone でカレンダーを共有

1. PC の Google カレンダーで「設定と共有」→「カレンダーの統合」
2. 「iCal 形式の非公開 URL」をコピー
3. 相手の iPhone: 設定 → カレンダー → アカウント → アカウントを追加 → その他 → 照会するカレンダーを追加 → URL を貼り付け

## 開発

```sh
make test     # macOS 標準の JavaScriptCore で gas/*.gs を読み込み、GAS API をスタブ化して検証（Node 不要）
make deploy   # テスト → clasp push → 既存デプロイを新バージョンで更新（Webhook URL は変わらない）
```

clasp は `package-lock.json` の integrity（sha512）と一致するものだけを `npm ci` で入れる。
`.npmrc` で install スクリプトの実行を無効にしている。clasp を更新するときは `npm install --save-exact @google/clasp@<版>` で lockfile ごと更新してコミットする。
`make deploy` のたびに GAS のバージョンが1つ増える（上限 200）。上限に近づいたら GAS エディタで古いバージョンを削除する。

## 注意事項

- 送ったテキストに含まれる日付（`MM/DD (曜日)` で始まる行すべて）の勤務イベントを削除してから登録し直す。一部の日だけ送っても他の日の予定は消えない
- GAS の無料枠で動作する（追加コスト不要）
- スクリプトプロパティに秘密情報を入れているため、コードに個人情報は含まれない

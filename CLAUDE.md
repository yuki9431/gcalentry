# gcalentry

## 検証コマンド
- `make test` — GAS API をスタブ化したテスト（macOS 標準の jsc で実行）。exit 0 で成功
- 実機の振る舞い（Calendar 登録・LINE 返信）はローカルで検証できない。GAS へデプロイして LINE からメッセージを送って確認する
- `make deploy` — テスト後に clasp で GAS へ反映。認証情報が要るためユーザーの手元でのみ実行する

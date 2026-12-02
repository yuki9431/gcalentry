// ==================================================
// LINE Webhook（Messaging API）
// ==================================================

/**
 * LINE の Webhook エンドポイント。ウェブアプリとしてデプロイして使う
 * GAS はリクエストヘッダを読めず署名検証できないため、送信者の userId で認可する
 * @param {Object} e
 */
function doPost(e) {
  const config = getConfig();
  const body = JSON.parse(e.postData.contents);
  for (const event of body.events || []) {
    try {
      handleLineEvent(config, event);
    } catch (err) {
      console.log("イベント処理エラー: " + err.stack);
    }
  }
  return ContentService.createTextOutput("OK");
}

/**
 * 1件の Webhook イベントを処理する
 * reply token は期限が短いため登録前に受付を返信し、登録失敗時だけ push で通知する
 * @param {Object} config
 * @param {Object} event
 */
function handleLineEvent(config, event) {
  if (event.type !== "message" || event.message.type !== "text") return;
  // グループ・トークルームでは反応しない
  if (!event.source || event.source.type !== "user") return;

  const userId = event.source.userId;
  if (!config.LINE_ALLOWED_USER_ID || userId !== config.LINE_ALLOWED_USER_ID) {
    console.log("許可されていないユーザーのメッセージを無視しました: " + userId);
    return;
  }

  const entries = parseShiftText(event.message.text);
  if (entries.length === 0) {
    sendLineMessage(config, "reply", { replyToken: event.replyToken },
      "シフトを読み取れませんでした。\n「03/01 (日) 11:15-20:15」の形式で送ってください。");
    return;
  }

  const workCount = entries.filter((entry) => entry.type === "work").length;
  const offCount = entries.length - workCount;
  sendLineMessage(config, "reply", { replyToken: event.replyToken },
    "受け付けました。勤務" + workCount + "件をカレンダーに登録します。" +
      (offCount > 0 ? "\n勤務なし" + offCount + "日は既存の勤務予定を削除します。" : ""));

  try {
    const result = registerEventsWithLock(config, entries);
    console.log("LINE 登録完了: " + result.deleted + "件削除, " + result.created + "件登録, " + result.skipped + "件スキップ");
  } catch (err) {
    console.log("登録エラー: " + err.stack);
    sendLineMessage(config, "push", { to: userId }, "登録に失敗しました: " + err.message);
  }
}

/**
 * Messaging API でテキストを送信する。失敗はログに残し例外にしない
 * @param {Object} config
 * @param {string} kind - "reply" または "push"
 * @param {Object} target - reply なら {replyToken}、push なら {to}
 * @param {string} text
 */
function sendLineMessage(config, kind, target, text) {
  const payload = Object.assign({}, target, { messages: [{ type: "text", text: text }] });
  let res;
  try {
    res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/" + kind, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + config.LINE_CHANNEL_ACCESS_TOKEN },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
  } catch (err) {
    // muteHttpExceptions は通信自体の失敗（DNS・タイムアウト・クォータ）を抑えない
    console.log("LINE " + kind + " 通信エラー: " + err.message);
    return;
  }
  if (res.getResponseCode() !== 200) {
    console.log("LINE " + kind + " 失敗: " + res.getResponseCode() + " " + res.getContentText());
  }
}

/**
 * チャネルアクセストークンが有効か確認する。GAS エディタから手動で実行する
 */
function checkLineToken() {
  const config = getConfig();
  const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/info", {
    headers: { Authorization: "Bearer " + config.LINE_CHANNEL_ACCESS_TOKEN },
    muteHttpExceptions: true,
  });
  console.log("LINE トークン確認: " + res.getResponseCode() + " " + res.getContentText());
}

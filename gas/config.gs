// ==================================================
// 設定値（変更はここだけでOK）
// ==================================================

function getConfig() {
  const props = PropertiesService.getScriptProperties();
  return {
    // Google Calendar のカレンダーID
    CALENDAR_ID: props.getProperty("CALENDAR_ID") || "primary",

    // イベントタイトル
    WORK_TITLE: props.getProperty("WORK_TITLE") || "仕事",

    // 休みとして扱うキーワード
    HOLIDAY_KEYWORDS: ["法定休", "シフト休"],

    // LINE Messaging API のチャネルアクセストークン
    LINE_CHANNEL_ACCESS_TOKEN: props.getProperty("LINE_CHANNEL_ACCESS_TOKEN") || "",

    // シフト登録を許可する LINE ユーザーID（カンマ区切りで複数可。未設定なら全員拒否）
    LINE_ALLOWED_USER_IDS: (props.getProperty("LINE_ALLOWED_USER_ID") || "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id),
  };
}

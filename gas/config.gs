// ==================================================
// 設定値（変更はここだけでOK）
// ==================================================

function getConfig() {
  const props = PropertiesService.getScriptProperties();
  return {
    // Google Drive上のシフトファイル名
    SHIFT_FILE_NAME: "shift.txt",

    // Google Drive上のシフトファイルを置くフォルダID
    SHIFT_FOLDER_ID: props.getProperty("SHIFT_FOLDER_ID") || "",

    // Google Calendar のカレンダーID
    CALENDAR_ID: props.getProperty("CALENDAR_ID") || "primary",

    // イベントタイトル
    WORK_TITLE: props.getProperty("WORK_TITLE") || "仕事",
    HOLIDAY_TITLE: props.getProperty("HOLIDAY_TITLE") || "休み",

    // 休みとして扱うキーワード
    HOLIDAY_KEYWORDS: ["法定休", "シフト休"],

    // 処理済みの最終更新日時を保存するプロパティキー
    LAST_PROCESSED_KEY: "lastProcessedTime",
  };
}

// ==================================================
// 設定値（変更はここだけでOK）
// ==================================================

const CONFIG = {
  // Google Drive上のシフトファイル名
  SHIFT_FILE_NAME: "shift.txt",

  // Google Drive上のシフトファイルを置くフォルダID
  // GASのスクリプトプロパティから取得（設定方法はREADME参照）
  SHIFT_FOLDER_ID:
    PropertiesService.getScriptProperties().getProperty("SHIFT_FOLDER_ID") ||
    "",

  // Google Calendar のカレンダーID（"primary" = デフォルトカレンダー）
  // 変更する場合はスクリプトプロパティ CALENDAR_ID を設定
  CALENDAR_ID:
    PropertiesService.getScriptProperties().getProperty("CALENDAR_ID") ||
    "primary",

  // イベントタイトル（スクリプトプロパティから取得）
  WORK_TITLE:
    PropertiesService.getScriptProperties().getProperty("WORK_TITLE") ||
    "仕事",
  HOLIDAY_TITLE:
    PropertiesService.getScriptProperties().getProperty("HOLIDAY_TITLE") ||
    "休み",

  // 休みとして扱うキーワード
  HOLIDAY_KEYWORDS: ["法定休", "シフト休"],

  // 処理済みの最終更新日時を保存するプロパティキー
  LAST_PROCESSED_KEY: "lastProcessedTime",
};

// ==================================================
// 設定値（変更はここだけでOK）
// ==================================================

const CONFIG = {
  // Google Drive上のシフトファイル名
  SHIFT_FILE_NAME: "shift.txt",

  // Google Drive上のシフトファイルを置くフォルダID
  // フォルダのURLが https://drive.google.com/drive/folders/XXXXX なら XXXXX の部分
  SHIFT_FOLDER_ID: "",

  // Google Calendar のカレンダーID（"primary" = デフォルトカレンダー）
  CALENDAR_ID: "primary",

  // イベントタイトル
  WORK_TITLE: "まゆちゃん仕事",
  HOLIDAY_TITLE: "まゆちゃん休み",

  // 休みとして扱うキーワード
  HOLIDAY_KEYWORDS: ["法定休", "シフト休"],

  // 処理済みの最終更新日時を保存するプロパティキー
  LAST_PROCESSED_KEY: "lastProcessedTime",
};

// ==================================================
// メイン処理（Drive監視 + Calendar登録）
// ==================================================

/**
 * メイン関数: Google Driveのシフトファイルを読み取り、Google Calendarに登録する
 * GASトリガーから定期実行される
 */
function main() {
  const file = getShiftFile();
  if (!file) {
    Logger.log("シフトファイルが見つかりません: " + CONFIG.SHIFT_FILE_NAME);
    return;
  }

  // ファイルの最終更新日時をチェック
  const lastUpdated = file.getLastUpdated().getTime().toString();
  const lastProcessed = PropertiesService.getScriptProperties().getProperty(
    CONFIG.LAST_PROCESSED_KEY
  );

  if (lastUpdated === lastProcessed) {
    Logger.log("ファイルに変更なし。スキップします。");
    return;
  }

  // テキストを読み取り・パース
  const text = file.getBlob().getDataAsString("UTF-8");
  const entries = parseShiftText(text);

  if (entries.length === 0) {
    Logger.log("パース結果が空です。テキストを確認してください。");
    return;
  }

  // カレンダーに登録
  const result = registerEvents(entries);

  // 処理済みとしてマーク
  PropertiesService.getScriptProperties().setProperty(
    CONFIG.LAST_PROCESSED_KEY,
    lastUpdated
  );

  Logger.log(
    "完了: " + result.created + "件登録, " + result.skipped + "件スキップ"
  );
}

/**
 * Google Driveからシフトファイルを取得する
 * @returns {GoogleAppsScript.Drive.File|null}
 */
function getShiftFile() {
  if (CONFIG.SHIFT_FOLDER_ID) {
    const folder = DriveApp.getFolderById(CONFIG.SHIFT_FOLDER_ID);
    const files = folder.getFilesByName(CONFIG.SHIFT_FILE_NAME);
    return files.hasNext() ? files.next() : null;
  }

  // フォルダID未設定の場合はDrive全体から検索
  const files = DriveApp.getFilesByName(CONFIG.SHIFT_FILE_NAME);
  return files.hasNext() ? files.next() : null;
}

/**
 * パース済みエントリをGoogle Calendarに登録する
 * 同じ日に同じタイトルのイベントが既にある場合はスキップ
 * @param {Array} entries - parseShiftTextの戻り値
 * @returns {{created: number, skipped: number}}
 */
function registerEvents(entries) {
  const calendar = CalendarApp.getCalendarById(CONFIG.CALENDAR_ID);
  let created = 0;
  let skipped = 0;

  for (const entry of entries) {
    const title =
      entry.type === "work" ? CONFIG.WORK_TITLE : CONFIG.HOLIDAY_TITLE;

    // 重複チェック
    if (isDuplicate(calendar, entry, title)) {
      Logger.log("スキップ（重複）: " + formatDate(entry.date) + " " + title);
      skipped++;
      continue;
    }

    if (entry.type === "work") {
      const start = buildDateTime(entry.date, entry.startTime);
      const end = buildDateTime(entry.date, entry.endTime);
      calendar.createEvent(title, start, end);
    } else {
      calendar.createAllDayEvent(title, entry.date);
    }

    Logger.log("登録: " + formatDate(entry.date) + " " + title);
    created++;
  }

  return { created: created, skipped: skipped };
}

/**
 * 同じ日に同じタイトルのイベントが既に存在するかチェック
 */
function isDuplicate(calendar, entry, title) {
  const dayStart = new Date(entry.date);
  const dayEnd = new Date(entry.date);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const existingEvents = calendar.getEvents(dayStart, dayEnd);
  return existingEvents.some(function (e) {
    return e.getTitle() === title;
  });
}

/**
 * 日付と時刻文字列からDateオブジェクトを生成
 * @param {Date} date
 * @param {string} timeStr - "HH:MM" 形式
 * @returns {Date}
 */
function buildDateTime(date, timeStr) {
  const parts = timeStr.split(":");
  const dt = new Date(date);
  dt.setHours(parseInt(parts[0], 10));
  dt.setMinutes(parseInt(parts[1], 10));
  dt.setSeconds(0);
  return dt;
}

/**
 * 日付を MM/DD 形式にフォーマット
 */
function formatDate(date) {
  const m = ("0" + (date.getMonth() + 1)).slice(-2);
  const d = ("0" + date.getDate()).slice(-2);
  return m + "/" + d;
}

// ==================================================
// セットアップ用
// ==================================================

/**
 * 初回セットアップ: 5分おきのトリガーを設定する
 * GASエディタから手動で1回実行する
 */
function setupTrigger() {
  // 既存トリガーを削除
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === "main") {
      ScriptApp.deleteTrigger(trigger);
    }
  }

  // 5分おきに実行
  ScriptApp.newTrigger("main").timeBased().everyMinutes(5).create();

  Logger.log("トリガーを設定しました（5分おき）");
}

/**
 * 処理済みフラグをリセットする（再登録したい場合に使用）
 */
function resetProcessedFlag() {
  PropertiesService.getScriptProperties().deleteProperty(
    CONFIG.LAST_PROCESSED_KEY
  );
  Logger.log("処理済みフラグをリセットしました");
}

/**
 * スクリプトプロパティを設定する（初回セットアップ用）
 * GASエディタから手動で1回実行する
 * 実行前に folderId を書き換えること
 */
function setProperties() {
  const props = {
    SHIFT_FOLDER_ID: "ここにフォルダIDを貼り付け",
    WORK_TITLE: "ここに勤務時のタイトル",
    HOLIDAY_TITLE: "ここに休み時のタイトル",
    // CALENDAR_ID: "primary",  // 変更する場合はコメント解除
  };

  const scriptProps = PropertiesService.getScriptProperties();
  for (const key in props) {
    scriptProps.setProperty(key, props[key]);
  }
  Logger.log("スクリプトプロパティを設定しました: " + JSON.stringify(props));
}

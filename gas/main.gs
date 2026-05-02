// ==================================================
// メイン処理（Drive監視 + Calendar登録）
// ==================================================

/**
 * メイン関数: Google Driveのシフトファイルを読み取り、Google Calendarに登録する
 * GASトリガーから定期実行される
 */
function main() {
  const config = getConfig();
  const file = getShiftFile(config);
  if (!file) {
    Logger.log("シフトファイルが見つかりません: " + config.SHIFT_FILE_NAME);
    return;
  }

  // ファイルの最終更新日時をチェック
  const lastUpdated = file.getLastUpdated().getTime().toString();
  const lastProcessed = PropertiesService.getScriptProperties().getProperty(
    config.LAST_PROCESSED_KEY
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
  const result = registerEvents(config, entries);

  // 処理済みとしてマーク
  PropertiesService.getScriptProperties().setProperty(
    config.LAST_PROCESSED_KEY,
    lastUpdated
  );

  Logger.log(
    "完了: " + result.deleted + "件削除, " + result.created + "件登録, " + result.skipped + "件スキップ"
  );
}

/**
 * Google Driveからシフトファイルを取得する
 * @param {Object} config
 * @returns {GoogleAppsScript.Drive.File|null}
 */
function getShiftFile(config) {
  if (config.SHIFT_FOLDER_ID) {
    const folder = DriveApp.getFolderById(config.SHIFT_FOLDER_ID);
    const files = folder.getFilesByName(config.SHIFT_FILE_NAME);
    return files.hasNext() ? files.next() : null;
  }

  // フォルダID未設定の場合はDrive全体から検索
  const files = DriveApp.getFilesByName(config.SHIFT_FILE_NAME);
  return files.hasNext() ? files.next() : null;
}

/**
 * パース済みエントリをGoogle Calendarに登録する
 * 同じ月の既存イベントを全削除してから再登録する
 * @param {Object} config
 * @param {Array} entries - parseShiftTextの戻り値
 * @returns {{created: number, deleted: number, skipped: number}}
 */
function registerEvents(config, entries) {
  const calendar = CalendarApp.getCalendarById(config.CALENDAR_ID);
  let created = 0;
  let skipped = 0;

  // エントリに含まれる月を特定して既存イベントを削除
  const deleted = deleteExistingEventsForMonths(calendar, config, entries);

  for (const entry of entries) {
    // 休みはスキップ
    if (entry.type === "holiday") {
      skipped++;
      continue;
    }

    const title = config.WORK_TITLE;

    if (entry.type === "work") {
      const start = buildDateTime(entry.date, entry.startTime);
      const end = buildDateTime(entry.date, entry.endTime);
      const event = calendar.createEvent(title, start, end);
      event.setColor(CalendarApp.EventColor.BLUE);
      Utilities.sleep(500);
    }

    Logger.log("登録: " + formatDate(entry.date) + " " + title);
    created++;
  }

  return { created: created, deleted: deleted, skipped: skipped };
}

/**
 * エントリに含まれる月の既存イベント（WORK_TITLE）を全削除する
 * @param {GoogleAppsScript.Calendar.Calendar} calendar
 * @param {Object} config
 * @param {Array} entries
 * @returns {number} 削除件数
 */
function deleteExistingEventsForMonths(calendar, config, entries) {
  // エントリから対象月を収集（重複排除）
  const months = {};
  for (const entry of entries) {
    const key = entry.date.getFullYear() + "-" + entry.date.getMonth();
    if (!months[key]) {
      months[key] = { year: entry.date.getFullYear(), month: entry.date.getMonth() };
    }
  }

  let deleted = 0;
  const title = config.WORK_TITLE;

  for (const key in months) {
    const m = months[key];
    const start = new Date(m.year, m.month, 1);
    const end = new Date(m.year, m.month + 1, 0, 23, 59, 59);

    const events = calendar.getEvents(start, end);
    for (const event of events) {
      if (event.getTitle() === title) {
        Logger.log("削除: " + formatDate(event.getStartTime()) + " " + event.getTitle());
        event.deleteEvent();
        deleted++;
        Utilities.sleep(500);
      }
    }
  }

  if (deleted > 0) {
    Logger.log("既存イベント " + deleted + "件を削除しました");
  }

  return deleted;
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
 * 指定タイトルのイベントを一括削除する
 * 削除したいタイトルを titles 配列に入れて実行
 */
function deleteEventsByTitle() {
  const titles = ["仕事"];  // ← 削除したいタイトルを指定
  const config = getConfig();
  const calendar = CalendarApp.getCalendarById(config.CALENDAR_ID);

  // 検索範囲: 今日から前後3ヶ月
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 3, 0);

  const events = calendar.getEvents(start, end);
  let deleted = 0;

  for (const event of events) {
    if (titles.indexOf(event.getTitle()) !== -1) {
      Logger.log("削除: " + formatDate(event.getStartTime()) + " " + event.getTitle());
      event.deleteEvent();
      deleted++;
    }
  }

  Logger.log("完了: " + deleted + "件削除");
}

/**
 * 処理済みフラグをリセットする（再登録したい場合に使用）
 */
function resetProcessedFlag() {
  const config = getConfig();
  PropertiesService.getScriptProperties().deleteProperty(
    config.LAST_PROCESSED_KEY
  );
  Logger.log("処理済みフラグをリセットしました");
}

/**
 * スクリプトプロパティを設定する（初回セットアップ用）
 * GASエディタから手動で1回実行する
 * 実行前に値を書き換えること
 */
function setProperties() {
  const props = {
    SHIFT_FOLDER_ID: "ここにフォルダIDを貼り付け",
    WORK_TITLE: "ここに勤務時のタイトル",
    // CALENDAR_ID: "primary",  // 変更する場合はコメント解除
  };

  const scriptProps = PropertiesService.getScriptProperties();
  for (const key in props) {
    scriptProps.setProperty(key, props[key]);
  }
  Logger.log("スクリプトプロパティを設定しました: " + JSON.stringify(props));
}

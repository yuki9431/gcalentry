// ==================================================
// カレンダー登録 + ユーティリティ
// ==================================================

/**
 * registerEvents を排他ロック付きで実行する
 * @param {Object} config
 * @param {Array} entries
 * @returns {{created: number, deleted: number, skipped: number}}
 */
function registerEventsWithLock(config, entries) {
  // Webhook が同時に走ると削除→登録が交錯して重複するため直列化する
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    return registerEvents(config, entries);
  } finally {
    lock.releaseLock();
  }
}

/**
 * パース済みエントリをGoogle Calendarに登録する
 * エントリの日付にある既存イベントを削除してから再登録する
 * @param {Object} config
 * @param {Array} entries - parseShiftTextの戻り値
 * @returns {{created: number, deleted: number, skipped: number}}
 */
function registerEvents(config, entries) {
  const calendar = CalendarApp.getCalendarById(config.CALENDAR_ID);
  let created = 0;
  let skipped = 0;

  const deleted = deleteExistingEventsForDates(calendar, config, entries);

  for (const entry of entries) {
    // 勤務以外（休み・その他）は登録しない
    if (entry.type !== "work") {
      skipped++;
      continue;
    }

    const title = config.WORK_TITLE;

    const start = buildDateTime(entry.date, entry.startTime);
    const end = buildDateTime(entry.date, entry.endTime);
    const event = calendar.createEvent(title, start, end);
    event.setColor(CalendarApp.EventColor.BLUE);
    Utilities.sleep(500);

    console.log("登録: " + formatDate(entry.date) + " " + title);
    created++;
  }

  return { created: created, deleted: deleted, skipped: skipped };
}

/**
 * エントリの日付（勤務以外も含む）にある既存イベント（WORK_TITLE）を削除する
 * 一部の日だけ送られても、それ以外の日の予定は消さない
 * @param {GoogleAppsScript.Calendar.Calendar} calendar
 * @param {Object} config
 * @param {Array} entries
 * @returns {number} 削除件数
 */
function deleteExistingEventsForDates(calendar, config, entries) {
  // 対象日と、まとめて取得するための対象月を収集（重複排除）
  const dates = {};
  const months = {};
  for (const entry of entries) {
    dates[entry.date.toDateString()] = true;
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
      if (event.getTitle() === title && dates[event.getStartTime().toDateString()]) {
        console.log("削除: " + formatDate(event.getStartTime()) + " " + event.getTitle());
        event.deleteEvent();
        deleted++;
        Utilities.sleep(500);
      }
    }
  }

  if (deleted > 0) {
    console.log("既存イベント " + deleted + "件を削除しました");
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
      console.log("削除: " + formatDate(event.getStartTime()) + " " + event.getTitle());
      event.deleteEvent();
      deleted++;
    }
  }

  console.log("完了: " + deleted + "件削除");
}

/**
 * スクリプトプロパティを設定する（初回セットアップ用）
 * GASエディタから手動で1回実行する
 * 実行前に値を書き換えること
 */
function setProperties() {
  const props = {
    WORK_TITLE: "ここに勤務時のタイトル",
    // 下の2つは値を書き換えてからコメント解除（再実行で設定済みの値を上書きしないため）
    // LINE_CHANNEL_ACCESS_TOKEN: "ここにチャネルアクセストークン",
    // LINE_ALLOWED_USER_ID: "ここに自分のLINEユーザーID",  // カンマ区切りで複数可
    // CALENDAR_ID: "primary",  // 変更する場合はコメント解除
  };

  const scriptProps = PropertiesService.getScriptProperties();
  for (const key in props) {
    scriptProps.setProperty(key, props[key]);
  }
  console.log("スクリプトプロパティを設定しました: " + Object.keys(props).join(", "));
}

// gas/*.gs と同じグローバルスコープで読み込み、GAS API をスタブ化して検証する（make test）

let props, calendarEvents, created, fetched, logs, lockReleased, fetchStatus;

function reset(initialProps) {
  props = Object.assign({}, initialProps);
  calendarEvents = [];
  created = [];
  fetched = [];
  logs = [];
  lockReleased = 0;
  fetchStatus = 200;
}

var PropertiesService = {
  getScriptProperties: () => ({
    getProperty: (k) => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = v; },
    deleteProperty: (k) => { delete props[k]; },
  }),
};
var console = { log: (m) => logs.push(String(m)) };
var Utilities = { sleep: () => {} };
var LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => { lockReleased++; } }) };
var ContentService = { createTextOutput: (t) => ({ text: t }) };
var UrlFetchApp = {
  fetch: (url, opts) => {
    fetched.push({ url: url, opts: opts });
    return { getResponseCode: () => fetchStatus, getContentText: () => "{\"message\":\"Invalid reply token\"}" };
  },
};
var CalendarApp = {
  EventColor: { BLUE: "9" },
  getCalendarById: () => ({
    createEvent: (title, start, end) => {
      created.push({ title: title, start: start, end: end });
      return { setColor: () => {} };
    },
    getEvents: (start, end) =>
      calendarEvents.filter((ev) => ev.start >= start && ev.start <= end).map((ev) => ({
        getTitle: () => ev.title,
        getStartTime: () => ev.start,
        deleteEvent: () => { ev.deleted = true; },
      })),
  }),
};

const USER = "Uallowed";
const BASE_PROPS = { WORK_TITLE: "仕事", LINE_CHANNEL_ACCESS_TOKEN: "SECRET-XYZ", LINE_ALLOWED_USER_ID: USER };

// inferYear が現在月基準なので、テストデータは今月で作る
const now = new Date();
const MM = ("0" + (now.getMonth() + 1)).slice(-2);
const SHIFT_TEXT = "今月のシフトは\n" + MM + "/01 (日) 11:15-20:15\r\n" + MM + "/02 (月) 08:45-20:15\n" + MM + "/04 (水) 法定休\n" + MM + "/05 (木) 有休\nです";

function webhook(events) {
  return doPost({ postData: { contents: JSON.stringify({ destination: "x", events: events }) } });
}

function textEvent(userId, text) {
  return { type: "message", replyToken: "rt", source: { type: "user", userId: userId }, message: { type: "text", text: text } };
}

function sentText(i) {
  return JSON.parse(fetched[i].opts.payload).messages[0].text;
}

function sentPayload(i) {
  return JSON.parse(fetched[i].opts.payload);
}

const tests = {
  "パーサー: 勤務と休みを判定しノイズ行を無視する"() {
    reset(BASE_PROPS);
    const entries = parseShiftText(SHIFT_TEXT);
    assertEq(entries.length, 4);
    assertEq(entries[0].type, "work");
    assertEq(entries[0].startTime, "11:15");
    assertEq(entries[1].endTime, "20:15");
    assertEq(entries[2].type, "holiday");
    assertEq(entries[3].type, "other");
  },

  "パーサー: 行の途中にある日付は勤務なしとして拾わない"() {
    reset(BASE_PROPS);
    assertEq(parseShiftText("【" + MM + "/01 (日)〜" + MM + "/28 (土)】\n変更: " + MM + "/01 (日)").length, 0);
  },

  "Webhook: 許可ユーザーのシフトを受付返信してから登録する"() {
    reset(BASE_PROPS);
    const res = webhook([textEvent(USER, SHIFT_TEXT)]);
    assertEq(res.text, "OK");
    assertEq(created.length, 2);
    assertEq(created[0].title, "仕事");
    assertEq(created[0].start.getHours() + ":" + created[0].start.getMinutes(), "11:15");
    assertEq(created[0].end.getHours() + ":" + created[0].end.getMinutes(), "20:15");
    assertEq(fetched.length, 1);
    assertEq(fetched[0].url, "https://api.line.me/v2/bot/message/reply");
    assertEq(fetched[0].opts.headers.Authorization, "Bearer SECRET-XYZ");
    assertEq(sentPayload(0).replyToken, "rt");
    assertEq(sentText(0), "受け付けました。勤務2件をカレンダーに登録します。\n勤務なし2日は既存の勤務予定を削除します。");
    assertEq(lockReleased, 1);
  },

  "Webhook: 送った日付（休み含む）の勤務イベントだけ置き換える"() {
    reset(BASE_PROPS);
    const at = (day) => new Date(now.getFullYear(), now.getMonth(), day, 9, 0);
    const onWorkDay = { title: "仕事", start: at(1) };
    const onHoliday = { title: "仕事", start: at(4) };
    const onOther = { title: "仕事", start: at(5) };
    const notListed = { title: "仕事", start: at(10) };
    const otherTitle = { title: "歯医者", start: at(1) };
    calendarEvents.push(onWorkDay, onHoliday, onOther, notListed, otherTitle);
    webhook([textEvent(USER, SHIFT_TEXT)]);
    assertEq(onWorkDay.deleted, true);
    assertEq(onHoliday.deleted, true);
    assertEq(onOther.deleted, true);
    assertEq(notListed.deleted, undefined);
    assertEq(otherTitle.deleted, undefined);
    assertEq(created.length, 2);
  },

  "Webhook: 許可されていないユーザーは登録も返信もしない"() {
    reset(BASE_PROPS);
    webhook([textEvent("Ustranger", SHIFT_TEXT)]);
    assertEq(created.length, 0);
    assertEq(fetched.length, 0);
  },

  "Webhook: カンマ区切りで複数ユーザーを許可し、返信は送信者に届く"() {
    reset(Object.assign({}, BASE_PROPS, { LINE_ALLOWED_USER_ID: " Uother , " + USER + " ," }));
    webhook([textEvent(USER, SHIFT_TEXT), textEvent("Uother", SHIFT_TEXT)]);
    assertEq(created.length, 4);
    assertEq(fetched.length, 2);
    webhook([textEvent("Ustranger", SHIFT_TEXT)]);
    assertEq(created.length, 4);
  },

  "Webhook: 許可リストの空要素で userId 無しのイベントが通らない"() {
    reset(Object.assign({}, BASE_PROPS, { LINE_ALLOWED_USER_ID: "," }));
    const ev = textEvent(USER, SHIFT_TEXT);
    delete ev.source.userId;
    webhook([ev, textEvent("", SHIFT_TEXT)]);
    assertEq(created.length, 0);
    assertEq(fetched.length, 0);
  },

  "Webhook: 許可ユーザー未設定なら全員拒否する"() {
    reset({ WORK_TITLE: "仕事", LINE_CHANNEL_ACCESS_TOKEN: "SECRET-XYZ" });
    webhook([textEvent(USER, SHIFT_TEXT)]);
    assertEq(created.length, 0);
    assertEq(fetched.length, 0);
  },

  "Webhook: 読み取れないテキストには使い方を返信する"() {
    reset(BASE_PROPS);
    webhook([textEvent(USER, "こんにちは")]);
    assertEq(created.length, 0);
    assertEq(sentText(0).indexOf("シフトを読み取れませんでした"), 0);
  },

  "Webhook: 登録中の例外は push で通知しロックを解放する"() {
    reset(BASE_PROPS);
    const orig = CalendarApp.getCalendarById;
    CalendarApp.getCalendarById = () => { throw new Error("boom"); };
    try {
      webhook([textEvent(USER, SHIFT_TEXT)]);
    } finally {
      CalendarApp.getCalendarById = orig;
    }
    assertEq(fetched.length, 2);
    assertEq(fetched[1].url, "https://api.line.me/v2/bot/message/push");
    assertEq(sentPayload(1).to, USER);
    assertEq(sentText(1), "登録に失敗しました: boom");
    assertEq(lockReleased, 1);
  },

  "Webhook: 返信が失敗しても登録を続け、後続イベントも処理して OK を返す"() {
    reset(BASE_PROPS);
    fetchStatus = 400;
    const res = webhook([textEvent(USER, SHIFT_TEXT), textEvent(USER, SHIFT_TEXT)]);
    assertEq(res.text, "OK");
    assertEq(created.length, 4);
    assertEq(logs.filter((l) => l.indexOf("LINE reply 失敗: 400") === 0).length, 2);
    assertEq(logs.some((l) => l.indexOf("SECRET-XYZ") !== -1), false);
  },

  "Webhook: 通信自体が失敗しても登録を続ける"() {
    reset(BASE_PROPS);
    const orig = UrlFetchApp.fetch;
    UrlFetchApp.fetch = () => { throw new Error("DNS error"); };
    try {
      assertEq(webhook([textEvent(USER, SHIFT_TEXT)]).text, "OK");
    } finally {
      UrlFetchApp.fetch = orig;
    }
    assertEq(created.length, 2);
    assertEq(logs.some((l) => l === "LINE reply 通信エラー: DNS error"), true);
  },

  "checkLineToken: 応答コードをログに出し、トークンは出さない"() {
    reset(BASE_PROPS);
    fetchStatus = 401;
    checkLineToken();
    assertEq(fetched[0].url, "https://api.line.me/v2/bot/info");
    assertEq(logs[0].indexOf("LINE トークン確認: 401"), 0);
    assertEq(logs.some((l) => l.indexOf("SECRET-XYZ") !== -1), false);
  },

  "Webhook: グループ内の発言には反応しない"() {
    reset(BASE_PROPS);
    const ev = textEvent(USER, SHIFT_TEXT);
    ev.source = { type: "group", groupId: "G1", userId: USER };
    webhook([ev]);
    assertEq(created.length, 0);
    assertEq(fetched.length, 0);
  },

  "Webhook: 検証リクエスト（events 空）とテキスト以外は何もしない"() {
    reset(BASE_PROPS);
    assertEq(webhook([]).text, "OK");
    webhook([{ type: "follow", replyToken: "rt", source: { userId: USER } }]);
    webhook([{ type: "message", replyToken: "rt", source: { userId: USER }, message: { type: "sticker" } }]);
    assertEq(created.length, 0);
    assertEq(fetched.length, 0);
  },
};


function assertEq(actual, expected) {
  if (actual !== expected) {
    throw new Error("expected " + JSON.stringify(expected) + " but got " + JSON.stringify(actual));
  }
}

let failed = 0;
for (const name in tests) {
  try {
    tests[name]();
    print("ok   " + name);
  } catch (err) {
    failed++;
    print("FAIL " + name + "\n     " + err.message);
  }
}
print((Object.keys(tests).length - failed) + " passed, " + failed + " failed");
if (failed > 0) throw new Error(failed + " test(s) failed");

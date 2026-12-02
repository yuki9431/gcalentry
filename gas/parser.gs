// ==================================================
// シフトテキストパーサー
// ==================================================

/**
 * シフトテキストをパースして構造化データに変換する
 * @param {string} text - シフトテキスト全文
 * @returns {Array<{date: Date, type: string, startTime: string|null, endTime: string|null}>} type は work / holiday / other
 */
function parseShiftText(text) {
  const config = getConfig();
  const lines = text.split("\n");
  const entries = [];
  const year = inferYear(text);

  const workPattern = /(\d{2})\/(\d{2})\s*\([日月火水木金土]\)\s*(\d{2}:\d{2})-(\d{2}:\d{2})/;
  const holidayPattern = new RegExp(
    "(\\d{2})/(\\d{2})\\s*\\([日月火水木金土]\\)\\s*(" +
      config.HOLIDAY_KEYWORDS.join("|") +
      ")"
  );
  // 勤務でも休みでもない日付行（有休など）。その日の既存勤務を消すために拾う
  const otherPattern = /^(\d{2})\/(\d{2})\s*\([日月火水木金土]\)/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const workMatch = trimmed.match(workPattern);
    if (workMatch) {
      const month = parseInt(workMatch[1], 10);
      const day = parseInt(workMatch[2], 10);
      entries.push({
        date: new Date(year, month - 1, day),
        type: "work",
        startTime: workMatch[3],
        endTime: workMatch[4],
      });
      continue;
    }

    const holidayMatch = trimmed.match(holidayPattern);
    if (holidayMatch) {
      const month = parseInt(holidayMatch[1], 10);
      const day = parseInt(holidayMatch[2], 10);
      entries.push({
        date: new Date(year, month - 1, day),
        type: "holiday",
        startTime: null,
        endTime: null,
      });
      continue;
    }

    const otherMatch = trimmed.match(otherPattern);
    if (otherMatch) {
      // 書式違いの勤務行がここに来ると削除だけされるため、確認できるよう残す
      console.log("勤務なしとして扱う行: " + trimmed);
      entries.push({
        date: new Date(year, parseInt(otherMatch[1], 10) - 1, parseInt(otherMatch[2], 10)),
        type: "other",
        startTime: null,
        endTime: null,
      });
      continue;
    }
    // マッチしない行（「今月のシフトは」「です」等）はスキップ
  }

  return entries;
}

/**
 * テキスト内の月情報から年を推定する
 * 最初に見つかった月が現在月より過去なら翌年とみなす
 * @param {string} text
 * @returns {number}
 */
function inferYear(text) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const monthMatch = text.match(/(\d{2})\/\d{2}/);
  if (monthMatch) {
    const firstMonth = parseInt(monthMatch[1], 10);
    if (firstMonth < currentMonth) {
      return currentYear + 1;
    }
  }

  return currentYear;
}

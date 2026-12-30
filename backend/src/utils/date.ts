// מחזיר תאריך חדש בתוספת מספר חודשים
export const addMonths = (date: Date, months: number): Date => {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
};

// מוסיף חודשים לתאריך YYYY-MM-DD. 31 בינואר ועוד חודש = סוף פברואר, ולא מרץ
export const addMonthsClamped = (dateKey: string, months: number): string => {
  const [y, m, d] = dateKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
};

// השרת באוויר עובד לפי שעון עולמי, לכן מחשבים במפורש לפי שעון ישראל
const israelParts = (date: Date): Record<string, string> =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jerusalem",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value])
  );

// YYYY-MM-DD לפי שעון ישראל
export const israelDateKey = (date: Date = new Date()): string => {
  const p = israelParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};

// הופך תאריך (YYYY-MM-DD) ושעה (HH:MM) בשעון ישראל לנקודת זמן
export const israelTimeToDate = (dateKey: string, time: string): Date => {
  const asUtc = new Date(`${dateKey}T${time}:00Z`).getTime();
  const offsetAt = (ms: number): number => {
    const p = israelParts(new Date(ms));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  };
  const guess = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(guess));
};

// שעה לפי שעון ישראל: HH:MM
export const israelTime = (date: Date): string => {
  const p = israelParts(date);
  return `${p.hour}:${p.minute}`;
};

// אותיות: 15 -> ט"ו, 787 -> תשפ"ז
const HEBREW_LETTERS: [number, string][] = [
  [400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"], [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"], [40, "מ"],
  [30, "ל"], [20, "כ"], [10, "י"], [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"], [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"],
];
const hebrewNumeral = (n: number): string => {
  let letters = "";
  let rest = n;
  // 15 ו-16 נכתבים ט"ו ו-ט"ז, גם בסוף מספר גדול
  const tail = rest % 100 === 15 ? "טו" : rest % 100 === 16 ? "טז" : "";
  if (tail) rest -= rest % 100;
  for (const [value, letter] of HEBREW_LETTERS) while (rest >= value) { letters += letter; rest -= value; }
  letters += tail;
  return letters.length === 1 ? `${letters}'` : `${letters.slice(0, -1)}"${letters.slice(-1)}`;
};

// תאריך עברי ליום לועזי (YYYY-MM-DD), לדוגמה: כ' טבת תשפ"ז
export const hebrewDate = (dateKey: string): string => {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { day: "numeric", year: "numeric", timeZone: "UTC" }).formatToParts(date);
  const number = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const month = new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { month: "long", timeZone: "UTC" }).format(date);
  return `${hebrewNumeral(number("day"))} ${month} ${hebrewNumeral(number("year") % 1000)}`;
};

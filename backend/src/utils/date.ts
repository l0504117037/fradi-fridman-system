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

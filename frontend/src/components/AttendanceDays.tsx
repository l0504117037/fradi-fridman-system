import { AttendanceEntry } from "../api/types";
import { formatDateKey, formatHebrewDate, formatHoursAmount, formatIsraelTime } from "../utils/date";
import { round2 } from "../utils/payments";

const DAY_LETTERS = ["א'", "ב'", "ג'", "ד'", "ה'", "ו'", "שבת"];

interface Day {
  key: string;
  employee: string;
  date: string;
  pairs: AttendanceEntry[]; // כניסות ויציאות, לפי הסדר
  added: number; // שעות שנוספו בלי כניסה ויציאה
  handwork: number;
  total: number;
  notes: string;
}

const groupByDay = (entries: AttendanceEntry[]): Day[] => {
  const groups = new Map<string, AttendanceEntry[]>();
  for (const e of entries) {
    const key = `${e.date} ${e.employee}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const sum = (list: AttendanceEntry[]) => round2(list.reduce((s, e) => s + (e.isOpen ? 0 : e.hours), 0));
  return Array.from(groups, ([key, list]) => ({
    key,
    employee: list[0].employee,
    date: list[0].date,
    pairs: list.filter((e) => e.clockIn).sort((a, b) => a.clockIn!.localeCompare(b.clockIn!)),
    added: sum(list.filter((e) => !e.clockIn)),
    handwork: sum(list.filter((e) => e.workType === "handwork")),
    total: sum(list),
    notes: list.map((e) => e.note).filter(Boolean).join(", "),
  })).sort((a, b) => b.key.localeCompare(a.key));
};

interface AttendanceDaysProps {
  entries: AttendanceEntry[];
  today: string;
  nameOf?: (employee: string) => string; // כשמציגים כמה עובדות יחד
  onEdit?: (day: { employee: string; date: string }) => void; // למנהלת בלבד
}

// שורה אחת לכל יום. כמה כניסות באותו יום מופיעות זו ליד זו
export default function AttendanceDays({ entries, today, nameOf, onEdit }: AttendanceDaysProps) {
  const days = groupByDay(entries);
  const pairCount = Math.max(1, ...days.map((d) => d.pairs.length));
  const pairIndexes = Array.from({ length: pairCount }, (_, i) => i);
  const hasAdded = days.some((d) => d.added > 0);
  const hasHandwork = days.some((d) => d.handwork > 0);
  const before = (nameOf ? 1 : 0) + 2 + pairCount * 2;

  return (
    <div className="days-scroll">
      <table className="days-table">
        <thead>
          <tr>
            {nameOf && <th>עובדת</th>}
            <th>תאריך</th>
            <th>תאריך עברי</th>
            {pairIndexes.map((i) => [<th key={`in${i}`}>כניסה</th>, <th key={`out${i}`}>יציאה</th>])}
            {hasAdded && <th>שעות שנוספו</th>}
            {hasHandwork && <th>מתוכן עבודות יד</th>}
            <th>סה"כ</th>
            {onEdit && <><th>הערה</th><th></th></>}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const date = new Date(`${d.date}T12:00:00`);
            return (
              <tr key={d.key}>
                {nameOf && <td>{nameOf(d.employee)}</td>}
                <td>{DAY_LETTERS[date.getDay()]} {formatDateKey(d.date)}</td>
                <td>{formatHebrewDate(date)}</td>
                {pairIndexes.map((i) => {
                  const e = d.pairs[i];
                  return [
                    <td key={`in${i}`}>{e ? formatIsraelTime(e.clockIn!) : ""}</td>,
                    <td key={`out${i}`}>
                      {!e ? ""
                        : e.clockOut ? formatIsraelTime(e.clockOut)
                        : e.date < today ? <span className="tag-missing">חסרה יציאה</span>
                        : "בעבודה"}
                    </td>,
                  ];
                })}
                {hasAdded && <td>{d.added > 0 ? formatHoursAmount(d.added) : ""}</td>}
                {hasHandwork && <td>{d.handwork > 0 ? formatHoursAmount(d.handwork) : ""}</td>}
                <td><strong>{formatHoursAmount(d.total)}</strong></td>
                {onEdit && (
                  <>
                    <td className="days-note">{d.notes}</td>
                    <td><button className="link-btn" onClick={() => onEdit(d)}>עריכה</button></td>
                  </>
                )}
              </tr>
            );
          })}
          {days.length === 0 && (
            <tr><td colSpan={before + 1 + (onEdit ? 2 : 0)}>אין רישומים בחודש הזה</td></tr>
          )}
        </tbody>
        {days.length > 0 && (
          <tfoot>
            <tr>
              <th colSpan={before}>סה"כ החודש</th>
              {hasAdded && <th>{formatHoursAmount(round2(days.reduce((s, d) => s + d.added, 0)))}</th>}
              {hasHandwork && <th>{formatHoursAmount(round2(days.reduce((s, d) => s + d.handwork, 0)))}</th>}
              <th>{formatHoursAmount(round2(days.reduce((s, d) => s + d.total, 0)))}</th>
              {onEdit && <><th></th><th></th></>}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

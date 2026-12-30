import { IAttendance } from "../models/Attendance";
import { hebrewDate, israelTime } from "./date";
import { round2 } from "./salary";
import { buildXlsx, SheetRow } from "./xlsx";

const DAY_LETTERS = ["א'", "ב'", "ג'", "ד'", "ה'", "ו'", "שבת"];

export interface AttendanceDay {
  date: string;
  pairs: IAttendance[]; // כניסות ויציאות, לפי הסדר
  added: number; // שעות שנוספו בלי כניסה ויציאה
  studio: number;
  handwork: number;
  notes: string;
}

// שורה אחת לכל יום, מהישן לחדש
export const groupByDay = (entries: IAttendance[]): AttendanceDay[] => {
  const days = new Map<string, IAttendance[]>();
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return Array.from(days, ([date, list]) => {
    const sum = (items: IAttendance[]) => round2(items.reduce((s, e) => s + (e.isOpen ? 0 : e.hours), 0));
    return {
      date,
      pairs: list.filter((e) => e.clockIn).sort((a, b) => a.clockIn!.getTime() - b.clockIn!.getTime()),
      added: sum(list.filter((e) => !e.clockIn)),
      studio: sum(list.filter((e) => e.workType === "studio")),
      handwork: sum(list.filter((e) => e.workType === "handwork")),
      notes: list.map((e) => e.note).filter(Boolean).join(", "),
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
};

const display = (key: string) => key.split("-").reverse().join("/");

export const periodLabel = (from: string, to: string) => `${display(from)} עד ${display(to)}`;

// קובץ אקסל של שעות עובדת אחת, בלי סכומי שכר
export const buildAttendanceSheet = (name: string, from: string, to: string, entries: IAttendance[]): Buffer => {
  const days = groupByDay(entries);
  const pairCount = Math.max(1, ...days.map((d) => d.pairs.length));
  const head = [
    "יום", "תאריך", "תאריך עברי",
    ...Array.from({ length: pairCount }, () => ["כניסה", "יציאה"]).flat(),
    "שעות שנוספו", "סטודיו", "עבודות יד", 'סה"כ שעות', "הערות",
  ];
  const total = (pick: (d: AttendanceDay) => number) => round2(days.reduce((s, d) => s + pick(d), 0));

  const rows: SheetRow[] = [
    { cells: [`דוח שעות – ${name}`], style: "title" },
    { cells: [periodLabel(from, to)] },
    { cells: [] },
    { cells: head, style: "head" },
    ...days.map((day): SheetRow => {
      const date = new Date(`${day.date}T00:00:00Z`);
      const times = Array.from({ length: pairCount }, (_, i) => {
        const e = day.pairs[i];
        return e ? [israelTime(e.clockIn!), e.clockOut ? israelTime(e.clockOut) : "חסרה יציאה"] : ["", ""];
      }).flat();
      return {
        cells: [
          DAY_LETTERS[date.getUTCDay()], date, hebrewDate(day.date), ...times,
          day.added || "", day.studio, day.handwork, round2(day.studio + day.handwork), day.notes,
        ],
      };
    }),
    {
      cells: [
        'סה"כ', "", "", ...Array(pairCount * 2).fill(""),
        total((d) => d.added) || "", total((d) => d.studio), total((d) => d.handwork), total((d) => d.studio + d.handwork), "",
      ],
      style: "total",
    },
  ];
  const widths = head.map((title) => (title === "הערות" ? 30 : title === "תאריך עברי" ? 18 : title === "יום" ? 8 : 13));
  return buildXlsx("שעות", rows, widths, 4);
};

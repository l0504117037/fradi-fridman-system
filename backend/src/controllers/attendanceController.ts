import { Request, Response } from "express";
import mongoose from "mongoose";
import Attendance from "../models/Attendance";
import Employee, { IEmployee } from "../models/Employee";
import EmployeeMonthly from "../models/EmployeeMonthly";
import { israelDateKey, israelTimeToDate } from "../utils/date";
import { calcSalary, round2, splitHours } from "../utils/salary";

// שגיאה עם הודעה שמוצגת למשתמשת
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const handle =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
      } else if ((err as { code?: number })?.code === 11000) {
        res.status(409).json({ error: "כבר קיימת כניסה פתוחה לעובדת ביום הזה" });
      } else {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    }
  };

const hoursBetween = (from: Date, to: Date): number =>
  round2(Math.max(0, to.getTime() - from.getTime()) / 3_600_000);

// ── החתמה עם קוד אישי ──

// הגבלת ניחושים: אחרי 10 קודים שגויים יש חסימה עד סוף חלון של 5 דקות
const MAX_FAILS = 10;
const WINDOW_MS = 5 * 60 * 1000;
const fails = new Map<string, { count: number; until: number }>();

// קוד שגוי מחזיר 404 ולא 401, כי הדפדפן מתנתק מהמערכת בכל תשובת 401
const findByCode = async (req: Request): Promise<IEmployee> => {
  const key = req.user!.id;
  const now = Date.now();
  let entry = fails.get(key);
  if (entry && entry.until <= now) {
    fails.delete(key);
    entry = undefined;
  }
  if (entry && entry.count >= MAX_FAILS) {
    throw new HttpError(429, "יותר מדי קודים שגויים. יש לנסות שוב בעוד כמה דקות");
  }

  const code = req.body?.code;
  const employee =
    typeof code === "string" && /^\d{4}$/.test(code) ? await Employee.findOne({ clockCode: code }) : null;
  if (!employee) {
    fails.set(key, { count: (fails.get(key)?.count ?? 0) + 1, until: entry?.until ?? now + WINDOW_MS });
    throw new HttpError(404, "הקוד לא נמצא. יש לבדוק ולנסות שוב");
  }
  return employee;
};

const sendStatus = async (employee: IEmployee, res: Response): Promise<void> => {
  const today = israelDateKey();
  const entries = await Attendance.find({
    employee: employee._id,
    date: { $regex: `^${today.slice(0, 7)}` },
  }).sort({ date: -1, clockIn: -1 });
  const open = entries.find((e) => e.isOpen && e.date === today);

  res.json({
    name: `${employee.firstName} ${employee.lastName}`,
    today,
    openSince: open?.clockIn ?? null,
    totalHours: round2(entries.reduce((s, e) => s + (e.isOpen ? 0 : e.hours), 0)),
    entries,
  });
};

export const clockStatus = handle(async (req, res) => {
  await sendStatus(await findByCode(req), res);
});

export const clockIn = handle(async (req, res) => {
  const employee = await findByCode(req);
  const now = new Date();
  await Attendance.create({
    employee: employee._id,
    date: israelDateKey(now),
    source: "clock",
    workType: "studio",
    clockIn: now,
    isOpen: true,
  });
  await sendStatus(employee, res);
});

export const clockOut = handle(async (req, res) => {
  const employee = await findByCode(req);
  const now = new Date();
  const open = await Attendance.findOne({ employee: employee._id, date: israelDateKey(now), isOpen: true });
  if (!open || !open.clockIn) throw new HttpError(409, "אין כניסה פתוחה מהיום");

  await Attendance.updateOne(
    { _id: open._id, isOpen: true },
    { clockOut: now, hours: hoursBetween(open.clockIn, now), isOpen: false }
  );
  await sendStatus(employee, res);
});

// ── ניהול (מנהלת בלבד) ──

const parseMonth = (value: unknown): string => {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new HttpError(400, "חודש לא תקין");
  }
  return value;
};

const findEmployee = async (id: unknown): Promise<IEmployee> => {
  const employee =
    typeof id === "string" && mongoose.isValidObjectId(id) ? await Employee.findById(id) : null;
  if (!employee) throw new HttpError(404, "העובדת לא נמצאה");
  return employee;
};

const findMonthly = (employeeId: unknown, month: string) => {
  const [y, m] = month.split("-").map(Number);
  return EmployeeMonthly.findOne({
    employee: employeeId,
    date: { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) },
  });
};

const sumHours = (entries: { workType: string; hours: number; isOpen: boolean }[]) => {
  const sum = (type: string) =>
    round2(entries.reduce((s, e) => s + (!e.isOpen && e.workType === type ? e.hours : 0), 0));
  return { studioHours: sum("studio"), handworkHours: sum("handwork") };
};

export const listAttendance = handle(async (req, res) => {
  const month = parseMonth(req.query.month);
  const today = israelDateKey();
  const [entries, openToday, employees] = await Promise.all([
    Attendance.find({ date: { $regex: `^${month}` } }).sort({ date: -1, clockIn: -1 }),
    Attendance.find({ date: today, isOpen: true }).sort({ clockIn: 1 }),
    Employee.find().sort({ firstName: 1, lastName: 1 }),
  ]);

  const summaries = await Promise.all(
    employees.map(async (emp) => {
      const own = entries.filter((e) => String(e.employee) === String(emp._id));
      const hours = sumHours(own);
      const monthly = await findMonthly(emp._id, month);
      return {
        employee: emp._id,
        name: `${emp.firstName} ${emp.lastName}`,
        ...hours,
        salary: calcSalary(emp, hours.studioHours, hours.handworkHours),
        openCount: own.filter((e) => e.isOpen).length,
        missingHandworkRate: hours.handworkHours > 0 && !emp.handworkRate,
        recorded: monthly
          ? { ...splitHours(monthly), salaryDue: monthly.salaryDue, salaryPaid: monthly.salaryPaid }
          : null,
      };
    })
  );

  res.json({
    today,
    entries,
    summaries,
    insideNow: openToday.map((e) => ({ employee: e.employee, since: e.clockIn })),
  });
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// בודק את הטופס של המנהלת: או שעת כניסה ויציאה, או מספר שעות
const parseEntry = (body: any) => {
  const { date, workType, note, hours } = body ?? {};
  const inTime = body?.clockIn || "";
  const outTime = body?.clockOut || "";
  const today = israelDateKey();

  const parsed = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsed || isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new HttpError(400, "תאריך לא תקין");
  }
  if (date > today) throw new HttpError(400, "אי אפשר לרשום שעות לתאריך עתידי");
  if (workType !== "studio" && workType !== "handwork") throw new HttpError(400, "יש לבחור סוג עבודה");

  const base = { date: date as string, workType: workType as string, note: typeof note === "string" ? note : "" };

  if (!inTime && !outTime) {
    if (typeof hours !== "number" || !(hours > 0 && hours <= 24)) {
      throw new HttpError(400, "מספר השעות צריך להיות בין 0 ל-24");
    }
    return { ...base, clockIn: null, clockOut: null, hours: round2(hours), isOpen: false };
  }

  if (!TIME.test(inTime)) throw new HttpError(400, "שעת כניסה לא תקינה");
  const from = israelTimeToDate(date, inTime);
  if (!outTime) {
    if (date !== today) throw new HttpError(400, "חסרה שעת יציאה");
    return { ...base, clockIn: from, clockOut: null, hours: 0, isOpen: true };
  }
  if (!TIME.test(outTime)) throw new HttpError(400, "שעת יציאה לא תקינה");
  const to = israelTimeToDate(date, outTime);
  if (to <= from) throw new HttpError(400, "שעת היציאה צריכה להיות אחרי שעת הכניסה");
  return { ...base, clockIn: from, clockOut: to, hours: hoursBetween(from, to), isOpen: false };
};

export const createAttendance = handle(async (req, res) => {
  const employee = await findEmployee(req.body?.employee);
  const saved = await Attendance.create({ ...parseEntry(req.body), employee: employee._id, source: "manual" });
  res.status(201).json(saved);
});

export const updateAttendance = handle(async (req, res) => {
  const updated = await Attendance.findByIdAndUpdate(req.params.id, parseEntry(req.body), { new: true });
  if (!updated) throw new HttpError(404, "הרישום לא נמצא");
  res.json(updated);
});

export const deleteAttendance = handle(async (req, res) => {
  const deleted = await Attendance.findByIdAndDelete(req.params.id);
  if (!deleted) throw new HttpError(404, "הרישום לא נמצא");
  res.status(204).send();
});

// העברת שעות הנוכחות לרשומה החודשית של השכר. הסכום ששולם נשאר כמו שהוא
export const applyToMonthly = handle(async (req, res) => {
  const month = parseMonth(req.body?.month);
  const employee = await findEmployee(req.body?.employee);
  const entries = await Attendance.find({ employee: employee._id, date: { $regex: `^${month}` }, isOpen: false });
  if (entries.length === 0) throw new HttpError(400, "אין שעות להעברה בחודש הזה");

  const { studioHours, handworkHours } = sumHours(entries);
  const record =
    (await findMonthly(employee._id, month)) ??
    new EmployeeMonthly({ employee: employee._id, date: new Date(`${month}-01`), salaryPaid: 0 });
  record.studioHours = studioHours;
  record.handworkHours = handworkHours;
  record.hoursWorked = round2(studioHours + handworkHours);
  record.salaryDue = calcSalary(employee, studioHours, handworkHours);
  await record.save();
  res.json(record);
});

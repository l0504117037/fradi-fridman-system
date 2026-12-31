import { Request, Response } from "express";
import mongoose from "mongoose";
import Attendance, { IAttendance } from "../models/Attendance";
import Employee, { IEmployee } from "../models/Employee";
import EmployeeMonthly, { IEmployeeMonthly } from "../models/EmployeeMonthly";
import HoursRequest from "../models/HoursRequest";
import { IPayment } from "../models/Payment";
import PunchRequest from "../models/PunchRequest";
import { buildAttendanceSheet, periodLabel } from "../utils/attendanceSheet";
import { israelDateKey, israelTimeToDate } from "../utils/date";
import { isEmailConfigured, sendHoursReport } from "../utils/email";
import { activeSum, buildPayments, parseDateKey, patchPayment } from "../utils/payments";
import { calcSalary, round2, splitHours } from "../utils/salary";
import { XLSX_TYPE } from "../utils/xlsx";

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

// כתובת מוסתרת, כדי שהעובדת תזהה אותה בלי שתוצג על מסך משותף: d***@example.com
const maskEmail = (email: string): string => email.replace(/^(.).*@/, "$1***@");

// month = איזה חודש להציג. ברירת מחדל: החודש הנוכחי
const sendStatus = async (employee: IEmployee, res: Response, month = israelDateKey().slice(0, 7)): Promise<void> => {
  const today = israelDateKey();
  const [entries, openEntries, requests, punchRequests] = await Promise.all([
    Attendance.find({ employee: employee._id, date: { $regex: `^${month}` } }).sort({ date: -1, clockIn: -1 }),
    Attendance.find({ employee: employee._id, isOpen: true, date: { $gte: oldestRequestDate() } })
      .sort({ date: 1 }).select("date clockIn"),
    HoursRequest.find({ employee: employee._id }).sort({ date: -1 }),
    PunchRequest.find({ employee: employee._id }).sort({ date: -1 }),
  ]);
  const { studioHours, handworkHours } = await summarizeMonth(employee, month, entries);

  res.json({
    name: fullName(employee),
    today,
    month,
    openSince: openEntries.find((e) => e.date === today)?.clockIn ?? null,
    openEntries,
    summary: { studioHours, handworkHours }, // בלי סכומי כסף: הסכום הנכון נמצא בתלוש
    email: employee.email ? maskEmail(employee.email) : null,
    requests,
    punchRequests,
    entries,
  });
};

export const clockStatus = handle(async (req, res) => {
  const month = req.body?.month === undefined ? undefined : parseMonth(req.body.month);
  await sendStatus(await findByCode(req), res, month);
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
  await syncMonthly(employee._id, open.date.slice(0, 7));
  await sendStatus(employee, res);
});

const MAX_RANGE_DAYS = 366;

const parseRange = (from: unknown, to: unknown): { from: string; to: string } => {
  let range;
  try {
    range = { from: parseDateKey(from), to: parseDateKey(to) };
  } catch {
    throw new HttpError(400, "יש לבחור תאריך התחלה ותאריך סיום");
  }
  if (range.from > range.to) throw new HttpError(400, "תאריך ההתחלה צריך להיות לפני תאריך הסיום");
  if ((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 > MAX_RANGE_DAYS) {
    throw new HttpError(400, "אפשר להוציא עד שנה אחת בכל פעם");
  }
  return range;
};

const fullName = (employee: IEmployee) => `${employee.firstName} ${employee.lastName}`;

const buildReport = async (employee: IEmployee, from: string, to: string): Promise<Buffer> => {
  const entries = await Attendance.find({ employee: employee._id, date: { $gte: from, $lte: to } });
  if (entries.length === 0) throw new HttpError(404, "אין שעות בתאריכים האלה");
  return buildAttendanceSheet(fullName(employee), from, to, entries);
};

// הגבלת שליחות: עד 5 מיילים בשעה לכל עובדת
const MAX_EMAILS = 5;
const EMAIL_WINDOW_MS = 60 * 60 * 1000;
const sentEmails = new Map<string, number[]>();

// העובדת שולחת לעצמה את השעות. נשלח רק לכתובת שרשומה בכרטיס שלה
export const emailHours = handle(async (req, res) => {
  const employee = await findByCode(req);
  const { from, to } = parseRange(req.body?.from, req.body?.to);
  if (!employee.email) throw new HttpError(400, "לא רשומה לך כתובת מייל. יש לפנות למנהלת");
  if (!isEmailConfigured()) throw new HttpError(503, "שליחת מיילים עוד לא הוגדרה במערכת. יש לפנות למנהלת");

  const file = await buildReport(employee, from, to);
  const key = String(employee._id);
  const recent = (sentEmails.get(key) ?? []).filter((t) => t > Date.now() - EMAIL_WINDOW_MS);
  if (recent.length >= MAX_EMAILS) throw new HttpError(429, "נשלחו כבר כמה מיילים. יש לנסות שוב בעוד שעה");
  sentEmails.set(key, [...recent, Date.now()]);
  try {
    await sendHoursReport(employee.email, employee.firstName, periodLabel(from, to), file);
  } catch (err) {
    console.error("Hours email failed:", err instanceof Error ? err.message : err);
    throw new HttpError(502, "המייל לא נשלח. יש לנסות שוב מאוחר יותר");
  }
  res.json({ email: maskEmail(employee.email) });
});

const MAX_REQUEST_DAYS = 60;

const oldestRequestDate = (): string =>
  new Date(Date.parse(israelDateKey()) - MAX_REQUEST_DAYS * 86_400_000).toISOString().slice(0, 10);

const assertRecent = (date: string): void => {
  if (date < oldestRequestDate()) {
    throw new HttpError(400, `אפשר לרשום עד ${MAX_REQUEST_DAYS} יום אחורה. לתאריך ישן יותר יש לפנות למנהלת`);
  }
};

// העובדת רושמת לעצמה שעות עבודות יד. נכנס לשכר רק אחרי אישור המנהלת
export const requestHours = handle(async (req, res) => {
  const employee = await findByCode(req);
  const { date, hours, note } = parseEntry({
    date: req.body?.date, hours: req.body?.hours, note: req.body?.note, workType: "handwork",
  });
  assertRecent(date);
  if (hours <= 0) throw new HttpError(400, "יש להזין מספר שעות");
  try {
    await HoursRequest.create({ employee: employee._id, date, hours, note: note.slice(0, 200) });
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err;
    throw new HttpError(409, "כבר שלחת שעות לתאריך הזה, והן מחכות לאישור. לתיקון יש לפנות למנהלת");
  }
  res.status(201).json({ name: fullName(employee) });
});

// שעות שחופפות לרישום אחר באותו יום היו נספרות פעמיים
const assertNoOverlap = async (employeeId: unknown, date: string, from: Date, to: Date, ownId?: unknown) => {
  const others = await Attendance.find({ employee: employeeId, date, clockIn: { $ne: null }, _id: { $ne: ownId } });
  if (others.some((e) => from < (e.clockOut ?? e.clockIn!) && to > e.clockIn!)) {
    throw new HttpError(409, "השעות חופפות לשעות שכבר רשומות ביום הזה");
  }
};

// העובדת שכחה להחתים. אם יש באותו יום כניסה בלי יציאה, משלימים רק את היציאה
export const requestPunch = handle(async (req, res) => {
  const employee = await findByCode(req);
  const { date, clockOut, note } = req.body ?? {};
  if (!clockOut) throw new HttpError(400, "חסרה שעת יציאה");
  const open = typeof date === "string"
    ? await Attendance.findOne({ employee: employee._id, date, isOpen: true })
    : null;
  if (!open && !req.body?.clockIn) throw new HttpError(400, "חסרה שעת כניסה");
  // בכניסה פתוחה בודקים רק את התאריך ואת היציאה, ושעת הכניסה האמיתית מגיעה מהשעון
  const parsed = parseEntry({ date, note, workType: "studio", clockIn: open ? "00:00" : req.body.clockIn, clockOut });
  assertRecent(parsed.date);
  const from = open?.clockIn ?? parsed.clockIn!;
  const to = parsed.clockOut!;
  if (to > new Date()) throw new HttpError(400, "שעת היציאה עוד לא הגיעה");
  if (to <= from) throw new HttpError(400, "שעת היציאה צריכה להיות אחרי שעת הכניסה");
  await assertNoOverlap(employee._id, parsed.date, from, to, open?._id);
  try {
    await PunchRequest.create({
      employee: employee._id, date: parsed.date, clockIn: from, clockOut: to,
      attendance: open?._id, note: parsed.note.slice(0, 200),
    });
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err;
    throw new HttpError(409, "כבר שלחת תיקון לתאריך הזה, והוא מחכה לאישור. לשינוי יש לפנות למנהלת");
  }
  res.status(201).json({ name: fullName(employee) });
});

const sendFile = (res: Response, file: Buffer): void => {
  res.type(XLSX_TYPE).setHeader("Content-Disposition", 'attachment; filename="hours.xlsx"');
  res.send(file);
};

// העובדת מורידה את השעות של עצמה בלבד, לפי הקוד שלה
export const exportOwnHours = handle(async (req, res) => {
  const employee = await findByCode(req);
  const { from, to } = parseRange(req.body?.from, req.body?.to);
  sendFile(res, await buildReport(employee, from, to));
});

// ── ניהול (מנהלת בלבד) ──

const findRequest = async (id: unknown) => {
  const request = mongoose.isValidObjectId(id) ? await HoursRequest.findById(id) : null;
  if (!request) throw new HttpError(404, "הבקשה כבר טופלה. יש לרענן את הדף");
  return request;
};

export const countRequests = handle(async (_req, res) => {
  const counts = await Promise.all([HoursRequest.countDocuments(), PunchRequest.countDocuments()]);
  res.json({ count: counts[0] + counts[1] });
});

export const approveRequest = handle(async (req, res) => {
  const request = await findRequest(req.params.id);
  const employee = await findEmployee(String(request.employee));
  try {
    // הרישום מקבל את המזהה של הבקשה, ולכן אישור כפול לא יוסיף את השעות פעמיים
    await Attendance.create({
      _id: request._id, employee: employee._id, date: request.date, source: "manual",
      workType: "handwork", hours: request.hours, note: request.note,
    });
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err;
  }
  await HoursRequest.deleteOne({ _id: request._id });
  await syncMonthly(employee._id, request.date.slice(0, 7));
  res.status(204).send();
});

export const rejectRequest = handle(async (req, res) => {
  await (await findRequest(req.params.id)).deleteOne();
  res.status(204).send();
});

const findPunchRequest = async (id: unknown) => {
  const request = mongoose.isValidObjectId(id) ? await PunchRequest.findById(id) : null;
  if (!request) throw new HttpError(404, "הבקשה כבר טופלה. יש לרענן את הדף");
  return request;
};

export const approvePunch = handle(async (req, res) => {
  const request = await findPunchRequest(req.params.id);
  const employee = await findEmployee(String(request.employee));
  const { date, clockOut } = request;

  if (request.attendance) {
    const entry = await Attendance.findById(request.attendance);
    if (!entry?.clockIn) throw new HttpError(409, "הכניסה המקורית נמחקה. יש לדחות את הבקשה");
    if (entry.isOpen) {
      if (entry.date !== date || clockOut <= entry.clockIn) {
        throw new HttpError(409, "הכניסה השתנתה בינתיים. יש לדחות את הבקשה ולתקן ידנית");
      }
      await assertNoOverlap(employee._id, date, entry.clockIn, clockOut, entry._id);
      await Attendance.updateOne({ _id: entry._id, isOpen: true }, {
        clockOut, hours: hoursBetween(entry.clockIn, clockOut), isOpen: false,
        note: [entry.note, request.note].filter(Boolean).join(", "),
      });
    } else if (entry.clockOut?.getTime() !== clockOut.getTime()) {
      throw new HttpError(409, "כבר נרשמה יציאה ביום הזה. יש לדחות את הבקשה");
    }
  } else {
    await assertNoOverlap(employee._id, date, request.clockIn, clockOut, request._id);
    try {
      // המזהה של הבקשה מונע רישום כפול
      await Attendance.create({
        _id: request._id, employee: employee._id, date, source: "manual", workType: "studio",
        clockIn: request.clockIn, clockOut, hours: hoursBetween(request.clockIn, clockOut), note: request.note,
      });
    } catch (err) {
      if ((err as { code?: number })?.code !== 11000) throw err;
    }
  }
  await PunchRequest.deleteOne({ _id: request._id });
  await syncMonthly(employee._id, date.slice(0, 7));
  res.status(204).send();
});

export const rejectPunch = handle(async (req, res) => {
  await (await findPunchRequest(req.params.id)).deleteOne();
  res.status(204).send();
});

export const exportHours = handle(async (req, res) => {
  const employee = await findEmployee(req.query.employee);
  const { from, to } = parseRange(req.query.from, req.query.to);
  sendFile(res, await buildReport(employee, from, to));
});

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

// השעות של החודש, וכמה הן שוות לפי השכר לשעה. אם אין רישומים בשעון, לפי מה שנרשם ידנית בכרטיס שלה
const monthDue = (employee: IEmployee, entries: IAttendance[], monthly: IEmployeeMonthly | null) => {
  if (entries.some((e) => !e.isOpen)) {
    const hours = sumHours(entries);
    return { ...hours, due: calcSalary(employee, hours.studioHours, hours.handworkHours) };
  }
  return monthly && !monthly.fromClock
    ? { ...splitHours(monthly), due: monthly.salaryDue }
    : { studioHours: 0, handworkHours: 0, due: 0 };
};

// אחרי תיקון שעות: מעדכן את הרשומה בכרטיס העובדת, אם השעות שלה נלקחו מהשעון
const syncMonthly = async (employeeId: unknown, month: string): Promise<void> => {
  const monthly = await findMonthly(employeeId, month);
  const employee = monthly?.fromClock ? await Employee.findById(employeeId) : null;
  if (!monthly || !employee) return;
  const entries = await Attendance.find({ employee: employeeId, date: { $regex: `^${month}` } });
  const { studioHours, handworkHours, due } = monthDue(employee, entries, monthly);
  await EmployeeMonthly.updateOne({ _id: monthly._id }, {
    studioHours, handworkHours, hoursWorked: round2(studioHours + handworkHours), salaryDue: due,
  });
};

// סיכום של עובדת לחודש אחד. אותן שעות למנהלת ולעובדת עצמה
const summarizeMonth = async (employee: IEmployee, month: string, own: IAttendance[]) => {
  const monthly = await findMonthly(employee._id, month);
  const { studioHours, handworkHours, due } = monthDue(employee, own, monthly);
  const manual = monthly && !monthly.fromClock ? splitHours(monthly) : null;
  return {
    employee: employee._id,
    name: fullName(employee),
    studioHours,
    handworkHours,
    due, // לפי שעות, רק להשוואה לתלוש
    paid: monthly?.salaryPaid ?? 0,
    recordId: monthly?._id ?? null,
    payments: monthly?.payments ?? [],
    openCount: own.filter((e) => e.isOpen).length,
    missingHandworkRate: handworkHours > 0 && !employee.handworkRate,
    // שעות שהוקלדו בכרטיס ושונות מהשעון
    cardHours: manual && (manual.studioHours !== studioHours || manual.handworkHours !== handworkHours)
      ? round2(manual.studioHours + manual.handworkHours)
      : null,
  };
};

export const listAttendance = handle(async (req, res) => {
  const month = parseMonth(req.query.month);
  const today = israelDateKey();
  const [entries, openToday, employees, requests, punchRequests] = await Promise.all([
    Attendance.find({ date: { $regex: `^${month}` } }).sort({ date: -1, clockIn: -1 }),
    Attendance.find({ date: today, isOpen: true }).sort({ clockIn: 1 }),
    Employee.find().sort({ firstName: 1, lastName: 1 }),
    HoursRequest.find().sort({ date: 1 }), // מכל החודשים, כדי שלא יישכחו
    PunchRequest.find().sort({ date: 1 }),
  ]);

  const summaries = await Promise.all(
    employees.map(async (emp) => {
      const own = entries.filter((e) => String(e.employee) === String(emp._id));
      return summarizeMonth(emp, month, own);
    })
  );

  res.json({
    today,
    entries,
    summaries,
    requests,
    punchRequests,
    insideNow: openToday.map((e) => ({ employee: e.employee, since: e.clockIn })),
  });
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// בודק את הטופס של המנהלת: או שעת כניסה ויציאה, או מספר שעות
const parseEntry = (body: any, maxHours = 24) => {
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
    if (typeof hours !== "number" || !(hours > 0 && hours <= maxHours)) {
      throw new HttpError(400, "מספר השעות צריך להיות בין 0 ל-" + maxHours);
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
  await syncMonthly(employee._id, saved.date.slice(0, 7));
  res.status(201).json(saved);
});

export const updateAttendance = handle(async (req, res) => {
  const entry = await Attendance.findById(req.params.id);
  if (!entry) throw new HttpError(404, "הרישום לא נמצא");
  const oldMonth = entry.date.slice(0, 7);
  // רישום שנוסף מהכרטיס יכול להיות סיכום של חודש שלם, יותר מ-24 שעות
  entry.set(parseEntry(req.body, Math.max(24, entry.hours)));
  await entry.save();
  const newMonth = entry.date.slice(0, 7);
  await syncMonthly(entry.employee, newMonth);
  if (oldMonth !== newMonth) await syncMonthly(entry.employee, oldMonth);
  res.json(entry);
});

export const deleteAttendance = handle(async (req, res) => {
  const deleted = await Attendance.findByIdAndDelete(req.params.id);
  if (!deleted) throw new HttpError(404, "הרישום לא נמצא");
  await syncMonthly(deleted.employee, deleted.date.slice(0, 7));
  res.status(204).send();
});

const MAX_MONTH_HOURS = 744; // 31 יום

// הוספת שעות מכרטיס העובדת לחודש שכבר יש לו רשומה.
// כשהשעות של החודש מגיעות מהשעון הן נוספות כרישום ידני, ואחרת לסך השעות שבכרטיס
export const addHoursToMonth = handle(async (req, res) => {
  const month = parseMonth(req.body?.month);
  const employee = await findEmployee(req.body?.employee);
  const [studio, handwork] = [req.body?.studioHours ?? 0, req.body?.handworkHours ?? 0].map((h) => {
    if (typeof h !== "number" || !(h >= 0 && h <= MAX_MONTH_HOURS)) throw new HttpError(400, "מספר השעות לא תקין");
    return round2(h);
  });
  if (studio + handwork <= 0) throw new HttpError(400, "יש להזין מספר שעות");
  const monthly = await findMonthly(employee._id, month);
  if (!monthly) throw new HttpError(404, "אין עדיין רשומה לחודש הזה. יש לרענן את הדף");

  if (monthly.fromClock) {
    const [y, m] = month.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const today = israelDateKey();
    const base = {
      employee: employee._id, date: lastDay < today ? lastDay : today, source: "manual", note: "נוסף מכרטיס העובדת",
    };
    await Attendance.insertMany([
      ...(studio > 0 ? [{ ...base, workType: "studio", hours: studio }] : []),
      ...(handwork > 0 ? [{ ...base, workType: "handwork", hours: handwork }] : []),
    ]);
    await syncMonthly(employee._id, month);
  } else {
    const hours = splitHours(monthly);
    monthly.studioHours = round2(hours.studioHours + studio);
    monthly.handworkHours = round2(hours.handworkHours + handwork);
    monthly.hoursWorked = round2(monthly.studioHours + monthly.handworkHours);
    monthly.salaryDue = calcSalary(employee, monthly.studioHours, monthly.handworkHours);
    await monthly.save();
  }
  res.status(204).send();
});

// שגיאות של בדיקת התשלום מוצגות למשתמשת
const checked = <T>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : String(err));
  }
};

const CHANGED = "הנתונים השתנו בינתיים. יש לרענן ולנסות שוב";

// רישום המשכורות של כמה עובדות ביחד, לפי הסכום שבתלוש. התשלום לא משנה שעות.
// body: { month, payments: [{ employee, amount, method, date, expectedPaid }] }
// expectedPaid = כמה היה רשום ששולם כשהמסך נפתח, כדי ששליחה כפולה לא תירשם פעמיים
export const paySalaries = handle(async (req, res) => {
  const month = parseMonth(req.body?.month);
  const rows: unknown = req.body?.payments;
  if (!Array.isArray(rows) || rows.length === 0) throw new HttpError(400, "יש להזין תשלום");

  // בודקים את כולן לפני ששומרים, כדי ששגיאה בשורה אחת לא תשאיר חצי רשימה
  const checkedRows = await Promise.all(rows.map(async (row) => {
    const employee = await findEmployee(row?.employee);
    if (typeof row.expectedPaid !== "number") throw new HttpError(400, CHANGED);
    const [payment] = checked(() =>
      buildPayments({ payments: [{ method: row.method, amount: row.amount, date: parseDateKey(row.date) }] }, Infinity));
    return { employee, payment, expectedPaid: row.expectedPaid as number };
  }));
  if (new Set(checkedRows.map((r) => String(r.employee._id))).size !== checkedRows.length) {
    throw new HttpError(400, "אותה עובדת מופיעה פעמיים");
  }

  const results = await Promise.all(checkedRows.map(async ({ employee, payment, expectedPaid }) => ({
    employee: employee._id,
    saved: await addSalaryPayment(employee, month, payment, expectedPaid),
  })));
  res.json({ results });
});

// מחזיר false אם בינתיים נרשם תשלום אחר
const addSalaryPayment = async (
  employee: IEmployee, month: string, payment: IPayment, expectedPaid: number
): Promise<boolean> => {
  const monthly = await findMonthly(employee._id, month);
  if (monthly) {
    if (monthly.salaryPaid !== expectedPaid) return false;
    const saved = await EmployeeMonthly.updateOne(
      { _id: monthly._id, salaryPaid: expectedPaid, [`payments.${monthly.payments.length}`]: { $exists: false } },
      { $set: { salaryPaid: round2(expectedPaid + payment.amount) }, $push: { payments: payment } }
    );
    return saved.modifiedCount === 1;
  }
  if (expectedPaid !== 0) return false;
  const entries = await Attendance.find({ employee: employee._id, date: { $regex: `^${month}` } });
  const { studioHours, handworkHours, due } = monthDue(employee, entries, null);
  try {
    // fromClock: שעות שיתווספו אחרי התשלום ימשיכו להתעדכן ברשומה
    await EmployeeMonthly.create({
      employee: employee._id, date: new Date(`${month}-01`), studioHours, handworkHours,
      hoursWorked: round2(studioHours + handworkHours), salaryDue: due,
      salaryPaid: payment.amount, payments: [payment], fromClock: true,
    });
    return true;
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) return false;
    throw err;
  }
};

// תיקון תשלום שכבר נרשם, או סימון שלא עבר
export const updateSalaryPayment = handle(async (req, res) => {
  const id = String(req.params.id);
  const monthly = mongoose.isValidObjectId(id) ? await EmployeeMonthly.findById(id) : null;
  if (!monthly) throw new HttpError(404, "הרשומה לא נמצאה");
  const before = activeSum(monthly.payments);
  const paid = monthly.salaryPaid;
  const undocumented = round2(paid - before);
  checked(() => patchPayment(monthly.payments, Number(req.params.index), req.body ?? {}, Infinity));
  const payments = monthly.payments;
  const saved = await EmployeeMonthly.findOneAndUpdate(
    { _id: monthly._id, updatedAt: monthly.get("updatedAt") },
    { $set: { payments, salaryPaid: round2(undocumented + activeSum(payments)) } },
    { new: true }
  );
  if (!saved) throw new HttpError(409, CHANGED);
  res.json(saved);
});

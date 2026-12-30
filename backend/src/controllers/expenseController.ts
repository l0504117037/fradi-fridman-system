import { Request, Response } from "express";
import Expense, { RecurringExpense } from "../models/Expense";
import { israelDateKey } from "../utils/date";
import { recordDueExpenses } from "../utils/expenses";
import { buildPayments, parseAmount, parseDateKey, parseMethod } from "../utils/payments";
import { round2 } from "../utils/salary";

const getErrorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const parseName = (value: unknown): string => {
  const name = String(value ?? "").trim();
  if (!name) throw new Error("יש לכתוב על מה ההוצאה");
  return name;
};

// הסכום והתאריך של ההוצאה נגזרים מהתשלומים שלה
const parseExpense = (body: any) => {
  const name = parseName(body.name);
  const payments = buildPayments({ payments: body.payments }, Infinity);
  if (!payments.length) throw new Error("יש להזין סכום ואופן תשלום");
  return {
    name,
    payments,
    amount: round2(payments.reduce((s, p) => s + p.amount, 0)),
    date: new Date(Math.min(...payments.map((p) => p.date.getTime()))),
    note: String(body.note ?? "").trim(),
  };
};

export const getExpenses = async (_req: Request, res: Response) => {
  try {
    await recordDueExpenses();
    const [expenses, recurring] = await Promise.all([
      Expense.find().sort({ date: -1 }),
      RecurringExpense.find().sort({ name: 1 }),
    ]);
    res.json({ expenses, recurring });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

export const createExpense = async (req: Request, res: Response) => {
  try {
    res.status(201).json(await Expense.create(parseExpense(req.body)));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

export const updateExpense = async (req: Request, res: Response) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ error: "ההוצאה לא נמצאה" });
    expense.set(parseExpense(req.body));
    res.json(await expense.save());
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// דילוג על מועד אחד של הוצאה קבועה, או ביטול הדילוג
export const skipExpense = async (req: Request, res: Response) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense?.recurring) return res.status(404).json({ error: "ההוצאה הקבועה לא נמצאה" });
    expense.skipped = req.body.skipped === true;
    res.json(await expense.save());
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

export const deleteExpense = async (req: Request, res: Response) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ error: "ההוצאה לא נמצאה" });
    // מחיקה של מועד קבוע הייתה גורמת לו להירשם שוב
    if (expense.recurring) return res.status(409).json({ error: "על הוצאה קבועה אפשר לדלג, לא למחוק" });
    await expense.deleteOne();
    res.json({ message: "ההוצאה נמחקה" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

export const createRecurring = async (req: Request, res: Response) => {
  try {
    const { name, amount, everyMonths, startDate, method } = req.body;
    if (!Number.isInteger(everyMonths) || everyMonths < 1 || everyMonths > 60) {
      throw new Error("יש להזין כל כמה חודשים ההוצאה חוזרת");
    }
    const recurring = await RecurringExpense.create({
      name: parseName(name),
      amount: parseAmount(amount),
      everyMonths,
      startDate: parseDateKey(startDate),
      method: parseMethod(method),
    });
    res.status(201).json(recurring);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// שינוי שם, סכום או אופן תשלום: רק מועדים שעוד לא הגיעו משתנים
export const updateRecurring = async (req: Request, res: Response) => {
  try {
    const name = parseName(req.body.name);
    const amount = parseAmount(req.body.amount);
    const method = parseMethod(req.body.method);

    await recordDueExpenses(); // קודם רושמים את מה שכבר עבר, בסכום הישן
    const recurring = await RecurringExpense.findById(req.params.id);
    if (!recurring) return res.status(404).json({ error: "ההוצאה הקבועה לא נמצאה" });
    recurring.set({ name, amount, method });
    await recurring.save();

    const future = await Expense.find({ recurring: recurring._id, dueKey: { $gt: israelDateKey() } });
    for (const expense of future) {
      expense.set({ name, amount, payments: [{ amount, date: expense.date, method }] });
      await expense.save();
    }
    res.json(recurring);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// הפסקה: מה שכבר נרשם נשאר, ומהיום והלאה לא נרשם יותר
export const stopRecurring = async (req: Request, res: Response) => {
  try {
    await recordDueExpenses();
    const today = israelDateKey();
    const recurring = await RecurringExpense.findByIdAndUpdate(req.params.id, { endDate: today }, { new: true });
    if (!recurring) return res.status(404).json({ error: "ההוצאה הקבועה לא נמצאה" });
    await Expense.deleteMany({ recurring: recurring._id, dueKey: { $gt: today } });
    res.json(recurring);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// נרשמה בטעות: מוחק את ההוצאה הקבועה ואת כל המועדים שלה
export const deleteRecurring = async (req: Request, res: Response) => {
  try {
    const recurring = await RecurringExpense.findByIdAndDelete(req.params.id);
    if (!recurring) return res.status(404).json({ error: "ההוצאה הקבועה לא נמצאה" });
    await Expense.deleteMany({ recurring: recurring._id });
    res.json({ message: "ההוצאה הקבועה נמחקה" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

import { Request, Response } from "express";
import { ILineItem } from "../models/LineItem";
import Supplier from "../models/Supplier";
import SupplierConsignment, { ISupplierConsignment } from "../models/SupplierConsignment";
import { israelDateKey } from "../utils/date";
import { linesTotal, parseDescription } from "../utils/lineItems";
import { buildPayments, parseDateKey } from "../utils/payments";
import { round2 } from "../utils/salary";
import { Undo, undoAll } from "../utils/stock";

const getErrorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const toDate = (value: unknown): Date => new Date(`${parseDateKey(value || israelDateKey())}T00:00:00Z`);

const parsePositive = (value: unknown, message: string): number => {
  const n = round2(Number(value));
  if (!Number.isFinite(n) || n <= 0) throw new Error(message);
  return n;
};

const REOPEN = { $set: { status: "out" }, $unset: { returnedGrams: 1, closedAt: 1, purchase: 1 } };

// נקרא כשמוחקים את הקנייה שנוצרה מהחישוב: השיער חוזר להיות פתוח
export const reopenForPurchase = (purchaseId: unknown) =>
  SupplierConsignment.updateMany({ purchase: purchaseId }, REOPEN);

export const getConsignments = async (req: Request, res: Response) => {
  try {
    res.json(await SupplierConsignment.find({ supplier: req.params.id }).sort({ takenAt: -1, createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// לקיחה בקומיסיון, בלי חוב. body: { date, items: [{ description, grams, price, per }] }
export const addConsignments = async (req: Request, res: Response) => {
  try {
    if (!(await Supplier.exists({ _id: req.params.id }))) return res.status(404).json({ error: "הספק לא נמצא" });
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) throw new Error("יש להוסיף לפחות שורה אחת");
    const takenAt = toDate(req.body.date);
    const rows = items.map((item: any) => {
      if (![1, 100, 1000].includes(item?.per)) throw new Error("יש לבחור לכמה גרם המחיר");
      return {
        supplier: req.params.id,
        description: parseDescription(item.description),
        grams: parsePositive(item.grams, "יש להזין כמה גרם נלקחו"),
        price: parsePositive(item.price, "יש להזין מחיר לכל שורה"),
        per: item.per,
        takenAt,
      };
    });
    res.status(201).json(await SupplierConsignment.insertMany(rows));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// החזרה וחישוב: מה שלא הוחזר הופך לקנייה אחת מהספק.
// body: { date, items: [{ id, returnedGrams }], payments?, note? }
export const settleConsignments = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) return res.status(404).json({ error: "הספק לא נמצא" });
    const { items: input, note } = req.body;
    if (!Array.isArray(input) || !input.length) throw new Error("יש לכתוב כמה הוחזר, לפחות בשורה אחת");
    const date = toDate(req.body.date);

    const rows: { consignment: ISupplierConsignment; returned: number; used: number }[] = [];
    for (const line of input) {
      const consignment = await SupplierConsignment.findOne({ _id: line?.id, supplier: supplier._id, status: "out" });
      if (!consignment) throw new Error("השיער כבר לא רשום אצלך בקומיסיון, יש לרענן את הדף");
      const value = line.returnedGrams;
      const returned = round2(Number(value));
      if (typeof value !== "number" || !Number.isFinite(returned) || returned < 0) throw new Error("יש לכתוב כמה גרם הוחזר. אם לא הוחזר כלום כותבים 0");
      if (returned > consignment.grams) throw new Error(`${consignment.description}: אי אפשר להחזיר יותר ממה שנלקח`);
      if (date < consignment.takenAt) throw new Error("תאריך ההחזרה לפני תאריך הלקיחה");
      rows.push({ consignment, returned, used: round2(consignment.grams - returned) });
    }

    // כל שורה היא סכום אחד, כדי שמחיר לגרם לא יעוגל
    const lines: ILineItem[] = rows.filter((r) => r.used > 0).map(({ consignment: c, used }) => ({
      kind: "hair", refs: [], quantity: 1,
      description: `${used} גרם ${c.description} (מתוך ${c.grams})`,
      unitPrice: round2((used * c.price) / c.per),
    }));
    const amount = linesTotal(lines);
    const payments = buildPayments({ payments: req.body.payments }, amount);
    if (lines.length) {
      supplier.transactions.push({ type: "purchase", amount, date, note, items: lines, payments } as any);
      await supplier.validate();
    }
    const purchase = lines.length ? supplier.transactions[supplier.transactions.length - 1]._id : undefined;

    for (const { consignment, returned, used } of rows) {
      const closed = await SupplierConsignment.findOneAndUpdate(
        { _id: consignment._id, status: "out" },
        { status: "closed", returnedGrams: returned, closedAt: date, ...(used > 0 && { purchase }) }
      );
      if (!closed) throw new Error("השיער כבר לא רשום אצלך בקומיסיון, יש לרענן את הדף");
      undo.push(() => SupplierConsignment.updateOne({ _id: consignment._id }, REOPEN));
    }
    if (lines.length) await supplier.save();
    res.json({ amount });
  } catch (err) {
    await undoAll(undo);
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// ביטול סגירה שבה הכול הוחזר. כשנוצרה קנייה, מוחקים את הקנייה עצמה
export const reopenConsignment = async (req: Request, res: Response) => {
  try {
    const updated = await SupplierConsignment.findOneAndUpdate(
      { _id: req.params.consignmentId, supplier: req.params.id, status: "closed", purchase: { $exists: false } }, REOPEN, { new: true });
    if (!updated) return res.status(409).json({ error: "כדי לבטל, יש למחוק את הקנייה שנוצרה מהשיער הזה" });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// לקיחה שנרשמה בטעות
export const deleteConsignment = async (req: Request, res: Response) => {
  try {
    const deleted = await SupplierConsignment.findOneAndDelete({ _id: req.params.consignmentId, supplier: req.params.id, status: "out" });
    if (!deleted) return res.status(409).json({ error: "אפשר למחוק רק שיער שעדיין פתוח" });
    res.json({ message: "נמחק" });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

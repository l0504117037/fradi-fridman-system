import { Request, Response } from "express";
import { ILineItem } from "../models/LineItem";
import Product from "../models/Product";
import Supplier, { ISupplier, ISupplierTransaction } from "../models/Supplier";
import SupplierConsignment from "../models/SupplierConsignment";
import Wig, { IWig } from "../models/Wig";
import { linesTotal, parseDescription, parseKind, parseQuantity, parseUnitPrice } from "../utils/lineItems";
import { buildPayments, buildPaymentsToAdd, hasPayments, parseDateKey, patchPayment, summarizePayments } from "../utils/payments";
import { round2 } from "../utils/salary";
import { takeProduct, Undo, undoAll } from "../utils/stock";
import { prepareWigs, temporaryCodes, wigLabel } from "../utils/wigs";
import { reopenForPurchase } from "./consignmentController";

const getErrorMessage = (err: unknown): string => {
  if (err instanceof Error) return err.message;
  return String(err);
};

// כל הכסף ששולם בתנועה. תשלום ישן נשמר כסכום בלבד, בלי אופן תשלום
export const transactionPayments = (t: ISupplierTransaction) =>
  t.type === "payment" && !t.payments?.length ? [{ amount: t.amount, date: t.date }] : t.payments ?? [];

// מחשב סיכום: כמה נקנה, הוחזר, שולם עד היום, ישולם בהמשך, וכמה עוד לא הוסדר
const calcSummary = (transactions: ISupplierTransaction[]) => {
  const sum = (type: ISupplierTransaction["type"]) =>
    round2(transactions.reduce((s, t) => s + (t.type === type ? t.amount : 0), 0));
  const totalPurchased = sum("purchase");
  const totalReturned = sum("return");
  const { received, upcoming, unsettled } = summarizePayments(
    transactions.flatMap(transactionPayments),
    round2(totalPurchased - totalReturned)
  );
  return { totalPurchased, totalReturned, totalPaid: received, upcoming, balance: unsettled };
};

const withSummary = (supplier: ISupplier) => ({ ...supplier.toObject(), summary: calcSummary(supplier.transactions) });

// Create
export const createSupplier = async (req: Request, res: Response) => {
  try {
    const { transactions: _ignored, ...data } = req.body;
    const saved = await new Supplier(data).save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Read all
export const getSuppliers = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search
      ? { $or: [
          { name:  { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ]}
      : {};
    const suppliers = await Supplier.find(filter);
    res.json(suppliers.map(withSummary));
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// Read one
export const getSupplier = async (req: Request, res: Response) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) return res.status(404).json({ error: "Supplier not found" });
    res.json(withSummary(supplier));
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// Update - פרטי הספק בלבד, בלי התנועות
export const updateSupplier = async (req: Request, res: Response) => {
  try {
    const { transactions: _ignored, ...data } = req.body;
    const updated = await Supplier.findByIdAndUpdate(req.params.id, data, { new: true });
    if (!updated) return res.status(404).json({ error: "Supplier not found" });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Delete
export const deleteSupplier = async (req: Request, res: Response) => {
  try {
    if (await SupplierConsignment.exists({ supplier: req.params.id, status: "out" })) {
      return res.status(409).json({ error: "אי אפשר למחוק ספק שיש ממנו שיער בקומיסיון" });
    }
    const deleted = await Supplier.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: "Supplier not found" });
    res.json({ message: "Supplier deleted" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

interface PreparedLines {
  items: ILineItem[];
  apply: (undo: Undo[]) => Promise<void>; // עדכון המלאי, אחרי שהכול נבדק
}

const requireLines = (value: unknown): any[] => {
  if (!Array.isArray(value) || !value.length) throw new Error("יש להוסיף לפחות שורה אחת");
  return value;
};

// שורות של קנייה: { kind, quantity, unitPrice, description?, wig?: פרטי הפאה, productId?, product?: מוצר חדש, noStock? }
const preparePurchase = async (lines: unknown, supplierId: unknown): Promise<PreparedLines> => {
  const items: ILineItem[] = [];
  const wigs: IWig[] = [];
  const newProducts: InstanceType<typeof Product>[] = [];
  const stock: { id: unknown; quantity: number }[] = [];
  const nextCode = await temporaryCodes();
  const codes = new Set<string>();

  for (const line of requireLines(lines)) {
    const kind = parseKind(line.kind);
    const quantity = parseQuantity(line.quantity);
    const unitPrice = parseUnitPrice(line.unitPrice);

    if (kind === "Wig") {
      const added = await prepareWigs({ ...line.wig, cost: unitPrice, supplier: supplierId }, quantity, nextCode, codes);
      wigs.push(...added);
      items.push({ kind, refs: added.map((w) => w._id as any), description: added[0].name, quantity, unitPrice });
    } else if (kind === "Product") {
      let product = line.productId ? await Product.findById(line.productId) : null;
      if (line.productId && !product) throw new Error("המוצר לא נמצא");
      if (!product) {
        product = new Product({
          type: parseDescription(line.product?.type),
          price: parseUnitPrice(line.product?.price || 0), // בלי מחיר: מוצר לשימוש שלי
          warrantyTime: Number(line.product?.warrantyTime) || 0,
          quantity: 0,
        });
        newProducts.push(product);
      }
      const noStock = line.noStock === true;
      if (!noStock) stock.push({ id: product._id, quantity });
      items.push({ kind, refs: [product._id as any], description: product.type, quantity, unitPrice, ...(noStock && { noStock }) });
    } else {
      items.push({ kind, refs: [], description: parseDescription(line.description), quantity, unitPrice });
    }
  }

  return {
    items,
    apply: async (undo) => {
      if (wigs.length) {
        undo.push(() => Wig.deleteMany({ _id: { $in: wigs.map((w) => w._id) } }));
        await Wig.insertMany(wigs);
      }
      if (newProducts.length) {
        undo.push(() => Product.deleteMany({ _id: { $in: newProducts.map((p) => p._id) } }));
        await Product.insertMany(newProducts);
      }
      for (const { id, quantity } of stock) {
        await Product.updateOne({ _id: id }, { $inc: { quantity } });
        undo.push(() => Product.updateOne({ _id: id }, { $inc: { quantity: -quantity } }));
      }
    },
  };
};

// שורות של החזרה: { kind, quantity, unitPrice, wigId? / productId? / description?, noStock? }
const prepareReturn = async (lines: unknown, supplierId: unknown): Promise<PreparedLines> => {
  const items: ILineItem[] = [];
  for (const line of requireLines(lines)) {
    const kind = parseKind(line.kind);
    const unitPrice = parseUnitPrice(line.unitPrice);
    if (kind === "Wig") {
      const wig = await Wig.findById(line.wigId);
      if (!wig) throw new Error("יש לבחור פאה");
      if (String(wig.supplier ?? "") !== String(supplierId)) throw new Error(`הפאה ${wigLabel(wig)} לא נקנתה מהספק הזה`);
      items.push({ kind, refs: [wig._id as any], description: wigLabel(wig), quantity: 1, unitPrice });
    } else if (kind === "Product") {
      const product = await Product.findById(line.productId);
      if (!product) throw new Error("יש לבחור מוצר");
      items.push({ kind, refs: [product._id as any], description: product.type, quantity: parseQuantity(line.quantity), unitPrice, ...(line.noStock === true && { noStock: true }) });
    } else {
      items.push({ kind, refs: [], description: parseDescription(line.description), quantity: parseQuantity(line.quantity), unitPrice });
    }
  }
  return {
    items,
    apply: async (undo) => {
      for (const item of items) {
        if (item.kind === "Wig") {
          const id = item.refs[0];
          const taken = await Wig.findOneAndUpdate(
            { _id: id, quantity: 1 }, { $set: { quantity: 0, returnedToSupplier: true } });
          if (!taken) throw new Error(`הפאה ${item.description} לא נמצאת אצלך`);
          undo.push(() => Wig.updateOne({ _id: id }, { $set: { quantity: 1 }, $unset: { returnedToSupplier: 1 } }));
        } else if (item.kind === "Product" && !item.noStock) {
          await takeProduct(item.refs[0], item.quantity, undo);
        }
      }
    },
  };
};

// הוספת תנועה.
// קנייה / החזרה: { type, items, date, note, payments? }. תשלום כללי: { type: "payment", payments, note }
export const addTransaction = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const { type, date, note } = req.body;
    if (!["purchase", "return", "payment"].includes(type)) {
      return res.status(400).json({ error: "type must be purchase, return or payment" });
    }

    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) return res.status(404).json({ error: "Supplier not found" });

    const when = date ? new Date(`${parseDateKey(date)}T00:00:00Z`) : new Date();
    if (type === "payment") {
      const payments = buildPayments({ payments: req.body.payments }, Infinity);
      if (!payments.length) throw new Error("יש להזין תשלום");
      const amount = round2(payments.reduce((s, p) => s + p.amount, 0));
      supplier.transactions.push({ type, amount, date: when, note, payments } as any);
    } else {
      const prepared = type === "purchase"
        ? await preparePurchase(req.body.items, supplier._id)
        : await prepareReturn(req.body.items, supplier._id);
      const amount = linesTotal(prepared.items);
      if (amount <= 0) throw new Error("הסכום צריך להיות גדול מאפס");
      const payments = type === "purchase" ? buildPayments({ payments: req.body.payments }, amount) : [];
      supplier.transactions.push({ type, amount, date: when, note, items: prepared.items, payments } as any);
      await supplier.validate();
      await prepared.apply(undo);
    }

    await supplier.save();
    res.status(201).json(withSummary(supplier));
  } catch (err) {
    await undoAll(undo);
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

const findPurchase = async (req: Request) => {
  const supplier = await Supplier.findById(req.params.id);
  const purchase = supplier?.transactions.id(req.params.transactionId);
  return supplier && purchase?.type === "purchase" ? { supplier, purchase } : null;
};

export const addPurchasePayment = async (req: Request, res: Response) => {
  try {
    const found = await findPurchase(req);
    if (!found) return res.status(404).json({ error: "הקנייה לא נמצאה" });
    const { supplier, purchase } = found;
    purchase.payments.push(...buildPaymentsToAdd(req.body, purchase.amount, purchase.payments));
    await supplier.save();
    res.status(201).json(withSummary(supplier));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// תיקון תשלום, של קנייה או של תשלום כללי
export const updateTransactionPayment = async (req: Request, res: Response) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    const transaction = supplier?.transactions.id(req.params.transactionId);
    if (!supplier || !transaction) return res.status(404).json({ error: "התנועה לא נמצאה" });
    const general = transaction.type === "payment";
    patchPayment(transaction.payments, Number(req.params.index), req.body, general ? Infinity : transaction.amount);
    if (general) transaction.amount = round2(transaction.payments.reduce((s, p) => s + p.amount, 0));
    await supplier.save();
    res.json(withSummary(supplier));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// מחיקת קנייה שנרשמה בטעות: רק אם לא שולם עליה, וכל מה שנקנה עדיין במלאי
export const deletePurchase = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const found = await findPurchase(req);
    if (!found) return res.status(404).json({ error: "הקנייה לא נמצאה" });
    const { supplier, purchase } = found;
    if (hasPayments(purchase)) return res.status(409).json({ error: "אי אפשר למחוק קנייה שכבר שולם עליה" });

    const wigIds = purchase.items.filter((i) => i.kind === "Wig").flatMap((i) => i.refs);
    const wigs = await Wig.find({ _id: { $in: wigIds }, quantity: 1 });
    if (wigs.length !== wigIds.length) throw new Error("אי אפשר למחוק: חלק מהפאות כבר לא נמצאות אצלך");
    for (const item of purchase.items) {
      if (item.kind === "Product" && !item.noStock) await takeProduct(item.refs[0], item.quantity, undo);
    }
    purchase.deleteOne();
    await supplier.save();
    undo.length = 0;
    await Wig.deleteMany({ _id: { $in: wigIds } });
    await reopenForPurchase(purchase._id);
    res.json(withSummary(supplier));
  } catch (err) {
    await undoAll(undo);
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

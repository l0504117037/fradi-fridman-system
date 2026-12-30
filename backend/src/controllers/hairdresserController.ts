import { Request, Response } from "express";
import Hairdresser from "../models/Hairdresser";
import HairdresserSale from "../models/HairdresserSale";
import HairdresserLoan from "../models/HairdresserLoan";
import { ILineItem } from "../models/LineItem";
import Product from "../models/Product";
import Wig from "../models/Wig";
import { updateWithBlanks, withoutBlanks } from "../utils/contact";
import { linesTotal, parseDescription, parseKind, parseQuantity, parseUnitPrice, saleItems } from "../utils/lineItems";
import { buildPayments, buildPaymentsToAdd, hasPayments, parseDateKey, patchPayment, summarizePayments } from "../utils/payments";
import { round2 } from "../utils/salary";
import { wigLabel } from "../utils/wigs";

const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const getHairdressers = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search
      ? { $or: [
          { firstName: { $regex: search, $options: "i" } },
          { lastName:  { $regex: search, $options: "i" } },
          { phone:     { $regex: search, $options: "i" } },
        ]}
      : {};
    const [hairdressers, loans, sales] = await Promise.all([
      Hairdresser.find(filter),
      HairdresserLoan.find({ status: "out" }).select("hairdresser"),
      HairdresserSale.find().select("hairdresser totalPrice payments"),
    ]);
    // לכל פאנית: כמה פאות אצלה עכשיו, וכמה היא עוד חייבת
    res.json(hairdressers.map((h) => {
      const mine = (record: { hairdresser: unknown }) => String(record.hairdresser) === String(h._id);
      return {
        ...h.toObject(),
        heldCount: loans.filter(mine).length,
        balance: round2(sales.filter(mine).reduce((s, x) => s + summarizePayments(x.payments, x.totalPrice).unsettled, 0)),
      };
    }));
  } catch (e) { res.status(500).json({ error: err(e) }); }
};

export const getHairdresserById = async (req: Request, res: Response) => {
  try {
    const h = await Hairdresser.findById(req.params.id);
    if (!h) return res.status(404).json({ error: "לא נמצאה פאנית" });
    res.json(h);
  } catch (e) { res.status(500).json({ error: err(e) }); }
};

export const getHairdresserDetail = async (req: Request, res: Response) => {
  try {
    const hairdresser = await Hairdresser.findById(req.params.id);
    if (!hairdresser) return res.status(404).json({ error: "לא נמצאה פאנית" });
    const [sales, loans] = await Promise.all([
      HairdresserSale.find({ hairdresser: req.params.id }).populate("wig").sort({ date: -1 }),
      HairdresserLoan.find({ hairdresser: req.params.id }).populate("wig", "code name color size category price").sort({ takenAt: -1 }),
    ]);
    res.json({ hairdresser, sales, loans });
  } catch (e) { res.status(500).json({ error: err(e) }); }
};

export const createHairdresser = async (req: Request, res: Response) => {
  try {
    const h = await new Hairdresser(withoutBlanks(req.body, ["phone", "email"])).save();
    res.status(201).json(h);
  } catch (e) { res.status(400).json({ error: err(e) }); }
};

export const updateHairdresser = async (req: Request, res: Response) => {
  try {
    const h = await Hairdresser.findByIdAndUpdate(req.params.id, updateWithBlanks(req.body, ["phone", "email"]), { new: true });
    if (!h) return res.status(404).json({ error: "לא נמצאה פאנית" });
    res.json(h);
  } catch (e) { res.status(400).json({ error: err(e) }); }
};

export const deleteHairdresser = async (req: Request, res: Response) => {
  try {
    const hairdresser = req.params.id;
    if ((await HairdresserSale.exists({ hairdresser })) || (await HairdresserLoan.exists({ hairdresser, status: "out" }))) {
      return res.status(409).json({ error: "אי אפשר למחוק פאנית שיש לה מכירות או פאות אצלה" });
    }
    const h = await Hairdresser.findByIdAndDelete(req.params.id);
    if (!h) return res.status(404).json({ error: "לא נמצאה פאנית" });
    res.json({ message: "נמחקה" });
  } catch (e) { res.status(500).json({ error: err(e) }); }
};

type Undo = () => Promise<unknown>;

const undoAll = async (undo: Undo[]) => {
  for (const step of undo.reverse()) await step();
};

const toDate = (value: unknown): Date => (value ? new Date(`${parseDateKey(value)}T00:00:00Z`) : new Date());

const takeWig = async (wigId: unknown, undo: Undo[]) => {
  const wig = await Wig.findOneAndUpdate({ _id: wigId, quantity: { $gt: 0 } }, { $inc: { quantity: -1 } });
  if (!wig) throw new Error("הפאה כבר לא במלאי");
  undo.push(() => Wig.updateOne({ _id: wigId }, { $inc: { quantity: 1 } }));
  return wig;
};

// מכירה אחת עם כמה שורות ותשלום אחד.
// body: { items: [{ kind, wigId? / loanId? / productId? / description?, quantity?, unitPrice }], date, payments?, note? }
export const addSale = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const hairdresser = await Hairdresser.findById(req.params.id);
    if (!hairdresser) return res.status(404).json({ error: "לא נמצאה פאנית" });
    // הפורמט הישן: פאה אחת בלבד
    const lines = req.body.items ?? [{ kind: "Wig", wigId: req.body.wigId, unitPrice: req.body.totalPrice }];
    if (!Array.isArray(lines) || !lines.length) throw new Error("יש להוסיף לפחות שורה אחת");

    const date = toDate(req.body.date);
    const parsed = lines.map((line: any) => {
      const kind = parseKind(line.kind);
      const free = kind !== "Wig" && kind !== "Product";
      return {
        ...line, kind,
        quantity: kind === "Wig" ? 1 : parseQuantity(line.quantity),
        unitPrice: parseUnitPrice(line.unitPrice),
        description: free ? parseDescription(line.description) : "",
      };
    });
    const totalPrice = linesTotal(parsed);
    // נבדק לפני שינוי מלאי
    const payments = buildPayments(req.body, totalPrice);

    const sale = new HairdresserSale({ hairdresser: hairdresser._id, totalPrice, date, payments, note: req.body.note });
    const items: ILineItem[] = [];
    for (const line of parsed) {
      const item: ILineItem = {
        kind: line.kind, refs: [], description: line.description, quantity: line.quantity, unitPrice: line.unitPrice,
      };
      if (line.kind === "Wig" && line.loanId) {
        const loan = await HairdresserLoan.findOneAndUpdate(
          { _id: line.loanId, hairdresser: hairdresser._id, status: "out" },
          { status: "sold", closedAt: date, sale: sale._id }
        );
        if (!loan) throw new Error("הפאה כבר לא רשומה אצל הפאנית");
        undo.push(() => HairdresserLoan.updateOne({ _id: loan._id }, { $set: { status: "out" }, $unset: { closedAt: 1, sale: 1 } }));
        const wig = await Wig.findById(loan.wig);
        item.refs = [loan.wig];
        item.loan = loan._id as any;
        item.description = wig ? wigLabel(wig) : "פאה";
      } else if (line.kind === "Wig") {
        const wig = await takeWig(line.wigId, undo);
        item.refs = [wig._id as any];
        item.description = wigLabel(wig);
      } else if (line.kind === "Product") {
        const product = await Product.findOneAndUpdate(
          { _id: line.productId, quantity: { $gte: line.quantity } }, { $inc: { quantity: -line.quantity } });
        if (!product) throw new Error("אין מספיק יחידות מהמוצר במלאי");
        undo.push(() => Product.updateOne({ _id: product._id }, { $inc: { quantity: line.quantity } }));
        item.refs = [product._id as any];
        item.description = product.type;
      }
      items.push(item);
    }
    sale.items = items;
    await sale.save();
    res.status(201).json(sale);
  } catch (e) {
    await undoAll(undo);
    res.status(400).json({ error: err(e) });
  }
};

// לקחה לניסיון: הפאות עוברות אליה, בלי חוב. body: { items: [{ wigId, price }], date }
export const addLoans = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const hairdresser = await Hairdresser.findById(req.params.id);
    if (!hairdresser) return res.status(404).json({ error: "לא נמצאה פאנית" });
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) throw new Error("יש לבחור לפחות פאה אחת");
    const takenAt = toDate(req.body.date);
    const loans = items.map((item: any) => ({
      hairdresser: hairdresser._id, wig: item.wigId, price: parseUnitPrice(item.price), takenAt, status: "out",
    }));
    for (const loan of loans) await takeWig(loan.wig, undo);
    res.status(201).json(await HairdresserLoan.insertMany(loans));
  } catch (e) {
    await undoAll(undo);
    res.status(400).json({ error: err(e) });
  }
};

// הפאה חזרה אליי
export const returnLoan = async (req: Request, res: Response) => {
  try {
    const loan = await HairdresserLoan.findOneAndUpdate(
      { _id: req.params.loanId, hairdresser: req.params.id, status: "out" },
      { status: "returned", closedAt: toDate(req.body.date) },
      { new: true }
    );
    if (!loan) return res.status(404).json({ error: "הפאה כבר לא רשומה אצל הפאנית" });
    await Wig.updateOne({ _id: loan.wig }, { $inc: { quantity: 1 } });
    res.json(loan);
  } catch (e) { res.status(400).json({ error: err(e) }); }
};

export const addPayment = async (req: Request, res: Response) => {
  try {
    const sale = await HairdresserSale.findById(req.params.saleId);
    if (!sale) return res.status(404).json({ error: "מכירה לא נמצאה" });
    sale.payments.push(...buildPaymentsToAdd(req.body, sale.totalPrice, sale.payments));
    await sale.save();
    res.json(sale);
  } catch (e) { res.status(400).json({ error: err(e) }); }
};

export const updatePayment = async (req: Request, res: Response) => {
  try {
    const sale = await HairdresserSale.findById(req.params.saleId);
    if (!sale) return res.status(404).json({ error: "מכירה לא נמצאה" });
    patchPayment(sale.payments, Number(req.params.index), req.body, sale.totalPrice);
    await sale.save();
    res.json(sale);
  } catch (e) { res.status(400).json({ error: err(e) }); }
};

export const deleteSale = async (req: Request, res: Response) => {
  try {
    const sale = await HairdresserSale.findById(req.params.saleId);
    if (!sale) return res.status(404).json({ error: "מכירה לא נמצאה" });
    if (hasPayments(sale)) return res.status(409).json({ error: "אי אפשר למחוק מכירה שכבר שולם עליה" });
    await sale.deleteOne();
    // מחזירים כל דבר למקום שממנו הגיע: פאה שהייתה לניסיון חוזרת להיות אצל הפאנית
    for (const item of saleItems(sale)) {
      if (item.loan) {
        await HairdresserLoan.updateOne({ _id: item.loan }, { $set: { status: "out" }, $unset: { closedAt: 1, sale: 1 } });
      } else if (item.kind === "Wig") {
        await Wig.updateOne({ _id: item.refs[0] }, { $inc: { quantity: 1 } });
      } else if (item.kind === "Product") {
        await Product.updateOne({ _id: item.refs[0] }, { $inc: { quantity: item.quantity } });
      }
    }
    res.json({ message: "נמחקה" });
  } catch (e) { res.status(500).json({ error: err(e) }); }
};

import { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import Customer from "../models/Customer";
import { ILineItem } from "../models/LineItem";
import Product from "../models/Product";
import ProductSale from "../models/ProductSale";
import { addMonths, israelDateKey } from "../utils/date";
import { linesTotal, parseQuantity, parseUnitPrice } from "../utils/lineItems";
import { activeSum, buildPayments, buildPaymentsToAdd, hasPayments, parseDateKey, patchPayment } from "../utils/payments";
import { takeProduct, Undo, undoAll } from "../utils/stock";

const getErrorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const getProductSales = async (_req: Request, res: Response) => {
  try {
    res.json(await ProductSale.find().populate("customer", "firstname lastname").sort({ date: -1, createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// body: { customer?, buyerName?, items: [{ productId, quantity, unitPrice }], date?, payments?, note? }
export const createProductSale = async (req: Request, res: Response) => {
  const undo: Undo[] = [];
  try {
    const { customer, buyerName, items: lines, note } = req.body;
    if (!Array.isArray(lines) || !lines.length) throw new Error("יש להוסיף לפחות מוצר אחד");
    if (customer && !(isValidObjectId(customer) && (await Customer.exists({ _id: customer })))) throw new Error("הלקוחה לא נמצאה");

    const date = new Date(`${parseDateKey(req.body.date || israelDateKey())}T00:00:00Z`);
    const items: ILineItem[] = [];
    for (const line of lines) {
      const product = isValidObjectId(line?.productId) ? await Product.findById(line.productId) : null;
      if (!product) throw new Error("יש לבחור מוצר");
      items.push({
        kind: "Product", refs: [product._id as any], description: product.type,
        quantity: parseQuantity(line.quantity), unitPrice: parseUnitPrice(line.unitPrice),
        ...(product.warrantyTime > 0 && { warrantyEnd: addMonths(date, product.warrantyTime) }),
      });
    }
    const totalPrice = linesTotal(items);
    const payments = buildPayments({ payments: req.body.payments }, totalPrice);
    if (!customer && activeSum(payments) !== totalPrice) {
      throw new Error("במכירה בלי כרטיס צריך לרשום תשלום על כל הסכום");
    }

    const sale = new ProductSale({ customer: customer || undefined, buyerName: customer ? undefined : buyerName, items, totalPrice, date, payments, note });
    await sale.validate();
    for (const item of items) await takeProduct(item.refs[0], item.quantity, undo);
    await sale.save();
    res.status(201).json(sale);
  } catch (err) {
    await undoAll(undo);
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

export const addProductSalePayment = async (req: Request, res: Response) => {
  try {
    const sale = await ProductSale.findById(req.params.id);
    if (!sale) return res.status(404).json({ error: "המכירה לא נמצאה" });
    sale.payments.push(...buildPaymentsToAdd(req.body, sale.totalPrice, sale.payments));
    res.json(await sale.save());
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

export const updateProductSalePayment = async (req: Request, res: Response) => {
  try {
    const sale = await ProductSale.findById(req.params.id);
    if (!sale) return res.status(404).json({ error: "המכירה לא נמצאה" });
    patchPayment(sale.payments, Number(req.params.index), req.body, sale.totalPrice);
    res.json(await sale.save());
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// מכירה שנרשמה בטעות. מה ששולם לא נמחק
export const deleteProductSale = async (req: Request, res: Response) => {
  try {
    const sale = await ProductSale.findById(req.params.id);
    if (!sale) return res.status(404).json({ error: "המכירה לא נמצאה" });
    if (hasPayments(sale)) return res.status(409).json({ error: "אי אפשר למחוק מכירה שכבר שולם עליה" });
    // רק מי שמחקה בפועל מחזירה למלאי, גם בלחיצה כפולה
    const { deletedCount } = await ProductSale.deleteOne({ _id: sale._id, payments: { $size: 0 } });
    if (!deletedCount) return res.status(409).json({ error: "המכירה השתנתה בינתיים, יש לרענן את הדף" });
    for (const item of sale.items) await Product.updateOne({ _id: item.refs[0] }, { $inc: { quantity: item.quantity } });
    res.json({ message: "נמחקה" });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

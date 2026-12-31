import { Request, Response } from "express";
import { isManager } from "../middleware/auth";
import Customer from "../models/Customer";
import HairdresserSale from "../models/HairdresserSale";
import { ILineItem } from "../models/LineItem";
import Product from "../models/Product";
import ProductSale from "../models/ProductSale";
import Supplier from "../models/Supplier";
import { lineTotal } from "../utils/lineItems";
import { round2 } from "../utils/salary";

// Create product
export const createProduct = async (req: Request, res: Response) => {
  try {
    const product = new Product(req.body);
    const saved = await product.save();
    res.status(201).json(saved);
  } catch (err) {
    if (err instanceof Error) res.status(400).json({ error: err.message });
  }
};

// Read all products
export const getProducts = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search ? { type: { $regex: search, $options: "i" } } : {};
    const products = await Product.find(filter).select(isManager(req) ? "" : "type price quantity");
    res.json(products);
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ error: err.message });
  }
};

// לכל מוצר ולכל חודש: כמה נקנה מספקים (פחות החזרות) וכמה נמכר, מכל המקומות שמוכרים בהם
export const getProductStats = async (_req: Request, res: Response) => {
  try {
    const [suppliers, customers, hairdresserSales, productSales] = await Promise.all([
      Supplier.find().select("transactions"),
      Customer.find({ "purchases.itemType": "Product" }).select("purchases"),
      HairdresserSale.find().select("items date"),
      ProductSale.find().select("items date"),
    ]);
    const rows = new Map<string, { product: string; month: string; bought: number; boughtAmount: number; sold: number; soldAmount: number }>();
    const add = (type: "bought" | "sold", product: unknown, date: Date, quantity: number, amount: number) => {
      const month = date.toISOString().slice(0, 7);
      const key = `${product}|${month}`;
      const row = rows.get(key) ?? { product: String(product), month, bought: 0, boughtAmount: 0, sold: 0, soldAmount: 0 };
      const amountKey = type === "bought" ? "boughtAmount" : "soldAmount";
      row[type] += quantity;
      row[amountKey] = round2(row[amountKey] + amount);
      rows.set(key, row);
    };
    const addItems = (type: "bought" | "sold", record: { items: ILineItem[]; date: Date }, sign = 1) => {
      for (const item of record.items) {
        if (item.kind === "Product") add(type, item.refs[0], record.date, sign * item.quantity, sign * lineTotal(item));
      }
    };

    for (const supplier of suppliers) {
      for (const t of supplier.transactions) if (t.type !== "payment") addItems("bought", t, t.type === "return" ? -1 : 1);
    }
    for (const customer of customers) {
      for (const p of customer.purchases) if (p.itemType === "Product") add("sold", p.item, p.date, 1, p.totalPrice);
    }
    for (const sale of [...hairdresserSales, ...productSales]) addItems("sold", sale);
    res.json(Array.from(rows.values()));
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ error: err.message });
  }
};

// Read one product
export const getProduct = async (req: Request, res: Response) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: "Product not found" });
    res.json(product);
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ error: err.message });
  }
};

// Update product
export const updateProduct = async (req: Request, res: Response) => {
  try {
    const updated = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!updated) return res.status(404).json({ error: "Product not found" });
    res.json(updated);
  } catch (err) {
    if (err instanceof Error) res.status(400).json({ error: err.message });
  }
};

// עדכון המלאי, בלי לרשום הוצאה או מכירה. מספר שלילי = הורדה (למשל שימוש בסטודיו)
export const addStock = async (req: Request, res: Response) => {
  try {
    const { quantity } = req.body;
    if (!Number.isInteger(quantity) || quantity === 0) {
      return res.status(400).json({ error: "יש להזין כמה יחידות" });
    }
    const updated = await Product.findOneAndUpdate(
      { _id: req.params.id, ...(quantity < 0 && { quantity: { $gte: -quantity } }) }, { $inc: { quantity } }, { new: true });
    if (!updated) {
      if (await Product.exists({ _id: req.params.id })) return res.status(400).json({ error: "אין מספיק יחידות במלאי" });
      return res.status(404).json({ error: "המוצר לא נמצא" });
    }
    res.json(updated);
  } catch (err) {
    if (err instanceof Error) res.status(400).json({ error: err.message });
  }
};

// Delete product
export const deleteProduct = async (req: Request, res: Response) => {
  try {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: "Product not found" });
    res.json({ message: "Product deleted" });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ error: err.message });
  }

  
};

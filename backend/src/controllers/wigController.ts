import { Request, Response } from "express";
import { isManager } from "../middleware/auth";
import Customer from "../models/Customer";
import { IHairdresser } from "../models/Hairdresser";
import HairdresserLoan from "../models/HairdresserLoan";
import HairdresserSale from "../models/HairdresserSale";
import Wig, { IWig } from "../models/Wig";
import { assertCodeFree, prepareWigs, temporaryCodes } from "../utils/wigs";

const getErrorMessage = (err: unknown): string => {
  if (err instanceof Error) return err.message;
  return String(err);
};

// Create - רשומה נפרדת לכל פאה. body: פרטי הפאה + count (כמה פאות כאלה)
export const createWig = async (req: Request, res: Response) => {
  try {
    const { count, ...spec } = req.body;
    const wigs = await prepareWigs(spec, count ?? 1, await temporaryCodes(), new Set());
    res.status(201).json(await Wig.insertMany(wigs));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// איפה נמצאת הפאה: אצלי / אצל פאנית / נמכרה / הוחזרה לספק
const withLocation = async (wigs: IWig[]) => {
  const loans = await HairdresserLoan.find({ status: "out" }).populate<{ hairdresser: IHairdresser | null }>("hairdresser");
  const holders = new Map(loans.map((l) => [
    String(l.wig),
    l.hairdresser ? { _id: l.hairdresser._id, name: `${l.hairdresser.firstName} ${l.hairdresser.lastName}` } : { _id: "", name: "" },
  ]));
  return wigs.map((wig) => {
    const holder = holders.get(String(wig._id));
    const location = holder ? "hairdresser" : wig.quantity > 0 ? "studio" : wig.returnedToSupplier ? "supplier" : "sold";
    return { ...wig.toObject(), location, holder };
  });
};

// Read all
export const getWigs = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search
      ? { $or: [
          { name:  { $regex: search, $options: "i" } },
          { code:  { $regex: search, $options: "i" } },
          { color: { $regex: search, $options: "i" } },
          { size:  { $regex: search, $options: "i" } },
        ]}
      : {};
    if (!isManager(req)) {
      return res.json(await Wig.find(filter).select("code name color size category price quantity"));
    }
    res.json(await withLocation(await Wig.find(filter).populate("supplier", "name")));
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// Read one
export const getWig = async (req: Request, res: Response) => {
  try {
    const wig = await Wig.findById(req.params.id).populate("supplier", "name");
    if (!wig) return res.status(404).json({ error: "Wig not found" });
    res.json(wig);
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// Update - פרטי הפאה בלבד. המיקום משתנה רק דרך מכירה, השאלה או החזרה
export const updateWig = async (req: Request, res: Response) => {
  try {
    const wig = await Wig.findById(req.params.id);
    if (!wig) return res.status(404).json({ error: "Wig not found" });
    const { code, name, color, size, price, cost, warrantyTime, category, supplier } = req.body;
    if (code && code !== wig.code) await assertCodeFree(code, wig._id);
    wig.set({ code, name, color, size, price, cost, warrantyTime, category, supplier: supplier || undefined });
    res.json(await wig.save());
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Delete - רק פאה שלא נמכרה ולא נמצאת אצל פאנית, כדי שההיסטוריה תישאר שלמה
export const deleteWig = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const used =
      (await Customer.exists({ purchases: { $elemMatch: { itemType: "Wig", item: id } } })) ||
      (await HairdresserSale.exists({ $or: [{ wig: id }, { "items.refs": id }] })) ||
      (await HairdresserLoan.exists({ wig: id, status: { $ne: "returned" } }));
    if (used) return res.status(409).json({ error: "אי אפשר למחוק פאה שנמכרה או שנמצאת אצל פאנית" });
    const deleted = await Wig.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ error: "Wig not found" });
    res.json({ message: "Wig deleted" });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

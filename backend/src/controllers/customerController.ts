import { isManager } from "../middleware/auth";
import { buildPayments, buildPaymentsToAdd, hasPayments, patchPayment, summarizePayments } from "../utils/payments";
import { Request, Response } from "express";
import Customer from "../models/Customer";
import Product from "../models/Product";
import ProductSale from "../models/ProductSale";
import Wig from "../models/Wig";
import Service from "../models/Service";
import Appointment from "../models/Appointment";
import { updateWithBlanks, withoutBlanks } from "../utils/contact";
import { addMonths } from "../utils/date";

export function getErrorMessage(err: unknown): string {
  const dup = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (dup?.code === 11000 && dup.keyPattern?.mail) return "המייל כבר קיים אצל לקוחה אחרת";
  if (err instanceof Error) return err.message;
  return String(err);
}

// Create
export const createCustomer = async (req: Request, res: Response) => {
  try {
    const customer = new Customer(withoutBlanks(req.body, ["phone", "mail"]));
    const saved = await customer.save();
    res.status(201).json(saved);
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Read all
export const getCustomers = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search
      ? { $or: [
          { firstname: { $regex: search, $options: "i" } },
          { lastname:  { $regex: search, $options: "i" } },
          { phone:     { $regex: search, $options: "i" } },
          { mail:      { $regex: search, $options: "i" } },
        ]}
      : {};
    const customers = await Customer.find(filter).select(isManager(req) ? "" : "firstname lastname phone");
    res.json(customers);
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Read one
export const getCustomer = async (req: Request, res: Response) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: "Customer not found" });
    res.json(customer);
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Update
export const updateCustomer = async (req: Request, res: Response) => {
  try {
    const updated = await Customer.findByIdAndUpdate(req.params.id, updateWithBlanks(req.body, ["phone", "mail"]), { new: true });
    if (!updated) return res.status(404).json({ error: "Customer not found" });
    res.json(updated);
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// Delete
export const deleteCustomer = async (req: Request, res: Response) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: "Customer not found" });
    if (customer.purchases.some(hasPayments) || customer.services.some(hasPayments)) {
      return res.status(409).json({ error: "אי אפשר למחוק לקוחה שכבר שילמה" });
    }
    const sales = await ProductSale.find({ customer: customer._id }).select("payments");
    if (sales.some(hasPayments)) return res.status(409).json({ error: "אי אפשר למחוק לקוחה שכבר שילמה" });
    if (sales.length) return res.status(409).json({ error: "יש ללקוחה מכירת מוצרים. יש למחוק קודם את המכירה בכרטיס שלה" });
    await customer.deleteOne();
    res.json({ message: "Customer deleted" });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// =====================================================
// רכישות (מוצרים / פאות)
// =====================================================

// POST /api/customers/:customerId/purchase
// body: { itemType: "Product" | "Wig", itemId, totalPrice?, date?, payments?: [{ method, amount, date?, installments?, rows? }] }
export const addPurchase = async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const { itemType, itemId, totalPrice, date } = req.body;

    if (itemType !== "Product" && itemType !== "Wig") {
      return res.status(400).json({ error: "itemType must be 'Product' or 'Wig'" });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const item =
      itemType === "Product"
        ? await Product.findById(itemId)
        : await Wig.findById(itemId);

    if (!item) return res.status(404).json({ error: `${itemType} not found` });

    const purchaseDate = date ? new Date(date) : new Date();

    const payments = buildPayments(req.body, totalPrice ?? item.price, purchaseDate);

    // הורדה מהמלאי, רק אם נשאר
    const taken =
      itemType === "Product"
        ? await Product.findOneAndUpdate({ _id: item._id, quantity: { $gt: 0 } }, { $inc: { quantity: -1 } })
        : await Wig.findOneAndUpdate({ _id: item._id, quantity: { $gt: 0 } }, { $inc: { quantity: -1 } });
    if (!taken) return res.status(400).json({ error: "אין במלאי" });

    customer.purchases.push({
      itemType,
      item: item._id,
      totalPrice: totalPrice ?? item.price,
      payments,
      date: purchaseDate,
      warrantyEnd: addMonths(purchaseDate, item.warrantyTime),
    } as any);

    await customer.save();
    await customer.populate("purchases.item");

    res.status(201).json({ purchases: customer.purchases });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// GET /api/customers/:customerId/purchases
export const getPurchases = async (req: Request, res: Response) => {
  try {
    const customer = await Customer.findById(req.params.customerId).populate("purchases.item");
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    res.json({ purchases: customer.purchases });
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// POST /api/customers/:customerId/purchases/:purchaseId/payments
// body: { payments: [{ method, amount, date?, installments?, rows? }] }
export const addPurchasePayment = async (req: Request, res: Response) => {
  try {
    const { customerId, purchaseId } = req.params;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const purchase = customer.purchases.id(purchaseId);
    if (!purchase) return res.status(404).json({ error: "Purchase not found" });

    purchase.payments.push(...buildPaymentsToAdd(req.body, purchase.totalPrice, purchase.payments));

    await customer.save();
    await customer.populate("purchases.item");

    res.status(201).json({ purchase: customer.purchases.id(purchaseId) });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// PATCH /api/customers/:customerId/purchases/:purchaseId/payments/:index
// PATCH /api/customers/:customerId/services/:serviceRecordId/payments/:index
// body: { expected: { amount, date }, amount?, date?, method?, chequeNumber?, returned? }
export const updatePayment = async (req: Request, res: Response) => {
  try {
    const { customerId, purchaseId, serviceRecordId, index } = req.params;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    if (purchaseId) {
      const purchase = customer.purchases.id(purchaseId);
      if (!purchase) return res.status(404).json({ error: "Purchase not found" });
      patchPayment(purchase.payments, Number(index), req.body, purchase.totalPrice);
    } else {
      const record = customer.services.id(serviceRecordId);
      if (!record) return res.status(404).json({ error: "Service record not found" });
      patchPayment(record.payments, Number(index), req.body, record.price);
    }

    await customer.save();
    res.json({ message: "התשלום עודכן" });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// DELETE /api/customers/:customerId/purchases/:purchaseId
// מוחק רכישה מההיסטוריה, מחזיר מלאי, ומוחק את התור המקושר בלוח השנה
export const deletePurchase = async (req: Request, res: Response) => {
  try {
    const { customerId, purchaseId } = req.params;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const purchase = customer.purchases.id(purchaseId);
    if (!purchase) return res.status(404).json({ error: "Purchase not found" });
    if (hasPayments(purchase)) {
      return res.status(409).json({ error: "אי אפשר למחוק קנייה שכבר שולם עליה" });
    }

    if (purchase.itemType === "Product") {
      await Product.findByIdAndUpdate(purchase.item, { $inc: { quantity: 1 } });
    } else {
      await Wig.findByIdAndUpdate(purchase.item, { $inc: { quantity: 1 } });
    }

    purchase.deleteOne();
    await customer.save();

    await Appointment.findOneAndDelete({ actionKind: "purchase", actionId: purchaseId });

    res.json({ message: "Purchase deleted" });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// =====================================================
// שירותים שבוצעו (חפיפה, סירוק, שיפוץ וכו')
// =====================================================

// POST /api/customers/:customerId/services
// body: { serviceId, price?, date?, note?, payments?: [{ method, amount, date?, installments?, rows? }] }
export const addService = async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const { serviceId, price, date, note } = req.body;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const service = await Service.findById(serviceId);
    if (!service) return res.status(404).json({ error: "Service not found" });

    const serviceDate = date ? new Date(date) : new Date();

    customer.services.push({
      service: service._id,
      price: price ?? service.price,
      payments: buildPayments(req.body, price ?? service.price, serviceDate),
      date: serviceDate,
      note,
    } as any);

    await customer.save();
    await customer.populate("services.service");

    res.status(201).json({ services: customer.services });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// POST /api/customers/:customerId/services/:serviceRecordId/payments
// body: { payments: [{ method, amount, date?, installments?, rows? }] }
export const addServicePayment = async (req: Request, res: Response) => {
  try {
    const { customerId, serviceRecordId } = req.params;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const record = customer.services.id(serviceRecordId);
    if (!record) return res.status(404).json({ error: "Service record not found" });

    record.payments.push(...buildPaymentsToAdd(req.body, record.price, record.payments));

    await customer.save();
    await customer.populate("services.service");

    res.status(201).json({ service: customer.services.id(serviceRecordId) });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// DELETE /api/customers/:customerId/services/:serviceRecordId
// מוחק רשומת שירות מההיסטוריה, ומוחק את התור המקושר בלוח השנה
export const deleteServiceRecord = async (req: Request, res: Response) => {
  try {
    const { customerId, serviceRecordId } = req.params;

    const customer = await Customer.findById(customerId);
    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const record = customer.services.id(serviceRecordId);
    if (!record) return res.status(404).json({ error: "Service record not found" });

    if (hasPayments(record)) {
      return res.status(409).json({ error: "אי אפשר למחוק שירות שכבר שולם עליו" });
    }

    record.deleteOne();
    await customer.save();

    await Appointment.findOneAndDelete({ actionKind: "service", actionId: serviceRecordId });

    res.json({ message: "Service record deleted" });
  } catch (err: unknown) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
};

// =====================================================
// היסטוריה מלאה (רכישות + שירותים, ממוין לפי תאריך)
// =====================================================

// GET /api/customers/:customerId/history
export const getCustomerHistory = async (req: Request, res: Response) => {
  try {
    const customer = await Customer.findById(req.params.customerId)
      .populate("purchases.item")
      .populate("services.service");

    if (!customer) return res.status(404).json({ error: "Customer not found" });

    const purchases = customer.purchases.map((p) => {
      const { received, upcoming, unsettled } = summarizePayments(p.payments, p.totalPrice);
      return {
        kind: "purchase" as const,
        _id: p._id,
        itemType: p.itemType,
        item: p.item,
        totalPrice: p.totalPrice,
        paid: received,
        upcoming,
        balance: unsettled,
        payments: p.payments,
        date: p.date,
        warrantyEnd: p.warrantyEnd,
      };
    });

    const services = customer.services.map((s) => {
      const { received, upcoming, unsettled } = summarizePayments(s.payments, s.price);
      return {
        kind: "service" as const,
        _id: s._id,
        service: s.service,
        price: s.price,
        paid: received,
        upcoming,
        balance: unsettled,
        payments: s.payments,
        date: s.date,
        note: s.note,
      };
    });

    // מכירות ממסך המוצרים
    const sales = (await ProductSale.find({ customer: customer._id })).map((s) => {
      const { received, upcoming, unsettled } = summarizePayments(s.payments, s.totalPrice);
      return {
        kind: "sale" as const,
        _id: s._id,
        items: s.items,
        totalPrice: s.totalPrice,
        paid: received,
        upcoming,
        balance: unsettled,
        payments: s.payments,
        date: s.date,
        note: s.note,
      };
    });

    const history = [...purchases, ...services, ...sales].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    res.json({
      customer: {
        _id: customer._id,
        firstname: customer.firstname,
        lastname: customer.lastname,
        phone: customer.phone,
        mail: customer.mail,
      },
      history,
    });
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

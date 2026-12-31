import { Request, Response } from "express";
import Customer from "../models/Customer";
import Product, { IProduct } from "../models/Product";
import Wig, { IWig } from "../models/Wig";
import Service, { IService } from "../models/Service";
import ProductSale from "../models/ProductSale";
import Supplier from "../models/Supplier";
import EmployeeMonthly from "../models/EmployeeMonthly";
import { round2 } from "../utils/salary";
import { israelDateKey } from "../utils/date";
import { IPayment, PaymentMethod } from "../models/Payment";
import { activeSum, paymentDay, summarizePayments } from "../utils/payments";
import Expense from "../models/Expense";
import { LineKind } from "../models/LineItem";
import { recordDueExpenses } from "../utils/expenses";
import { lineTotal, saleItems, splitPayments } from "../utils/lineItems";
import { transactionPayments } from "./supplierController";
import HairdresserSale from "../models/HairdresserSale";
import Hairdresser, { IHairdresser } from "../models/Hairdresser";

const getErrorMessage = (err: unknown): string => {
  if (err instanceof Error) return err.message;
  return String(err);
};

// סכומים לפי אופן תשלום. "none" = תשלום ישן שנרשם בלי אופן
type MethodKey = PaymentMethod | "none";
interface MethodAmount {
  method: MethodKey;
  received: number;
  upcoming: number;
}

const addMethodAmount = (list: MethodAmount[], payment: IPayment, today: string) => {
  if (payment.returned) return;
  const method = payment.method ?? "none";
  let entry = list.find((m) => m.method === method);
  if (!entry) list.push((entry = { method, received: 0, upcoming: 0 }));
  const field = paymentDay(payment) <= today ? "received" : "upcoming";
  entry[field] = round2(entry[field] + payment.amount);
};

interface MonthlySummaryEntry {
  month: string; // YYYY-MM
  itemName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number; // המכירות (או הקניות) של החודש, במחיר מלא
  received: number; // מה שעבר בפועל בחודש הזה, גם על מכירות של חודשים אחרים
  previous: number; // מתוך received: על מכירות של חודשים קודמים
  advance: number; // מתוך received: מקדמות על מכירות של חודשים הבאים
  upcoming: number; // תשלומים שתאריכם בחודש הזה, אבל עוד לא הגיע
  unsettled: number; // מהמכירות של החודש: מה שאין עליו תשלום בכלל
  methods: MethodAmount[]; // לפי תאריך התשלום. received מסתכם ל-received של השורה
}

const KIND_LABELS: Record<LineKind, string> = { Wig: "פאות", Product: "מוצרים", hair: "שיער", skin: "סקינים", other: "אחר" };

const monthKey = (date: Date): string => date.toISOString().slice(0, 7);

const getEntry = (map: Map<string, MonthlySummaryEntry>, month: string, itemName: string, unitPrice: number) => {
  const key = `${month}|${itemName}`;
  let entry = map.get(key);
  if (!entry) {
    entry = {
      month, itemName, unitPrice, quantity: 0, totalPrice: 0,
      received: 0, previous: 0, advance: 0, upcoming: 0, unsettled: 0, methods: [],
    };
    map.set(key, entry);
  }
  return entry;
};

// כל תשלום נרשם בחודש שלו. בלי saleMonth = תשלום כללי, שלא ידוע על איזו קנייה הוא
const addPayments = (
  map: Map<string, MonthlySummaryEntry>,
  itemName: string,
  unitPrice: number,
  payments: IPayment[],
  saleMonth?: string
) => {
  const today = israelDateKey();
  for (const p of payments) {
    if (p.returned || !p.amount) continue;
    const month = monthKey(p.date);
    const entry = getEntry(map, month, itemName, unitPrice);
    addMethodAmount(entry.methods, p, today);
    if (paymentDay(p) > today) {
      entry.upcoming = round2(entry.upcoming + p.amount);
      continue;
    }
    entry.received = round2(entry.received + p.amount);
    if (saleMonth && saleMonth < month) entry.previous = round2(entry.previous + p.amount);
    if (saleMonth && saleMonth > month) entry.advance = round2(entry.advance + p.amount);
  }
};

// המכירה נרשמת בחודש שלה, והתשלומים שלה כל אחד בחודש שלו
const addEntry = (
  map: Map<string, MonthlySummaryEntry>,
  month: string,
  itemName: string,
  unitPrice: number,
  totalPrice: number,
  payments: IPayment[],
  quantity = 1
) => {
  const entry = getEntry(map, month, itemName, unitPrice);
  entry.quantity = round2(entry.quantity + quantity);
  entry.totalPrice = round2(entry.totalPrice + totalPrice);
  entry.unsettled = round2(entry.unsettled + summarizePayments(payments, totalPrice).unsettled);
  addPayments(map, itemName, unitPrice, payments, month);
};

const toSortedArray = (map: Map<string, MonthlySummaryEntry>): MonthlySummaryEntry[] =>
  Array.from(map.values()).sort((a, b) => {
    if (a.month !== b.month) return b.month.localeCompare(a.month);
    return a.itemName.localeCompare(b.itemName, "he");
  });

// סיכום לפי חודש (לוח שנה לועזי) ופריט: עבור כל מוצר / פאה / שירות -
// כמה נמכר בחודש, וכמה כסף נכנס בו בפועל לפי תאריך התשלום, מצטבר על פני כל הלקוחות
export const getMonthlySummary = async (_req: Request, res: Response) => {
  try {
    const customers = await Customer.find().select("purchases services");

    const productIds = new Set<string>();
    const wigIds = new Set<string>();
    const serviceIds = new Set<string>();

    for (const customer of customers) {
      for (const purchase of customer.purchases) {
        const id = String(purchase.item);
        if (purchase.itemType === "Product") productIds.add(id);
        else wigIds.add(id);
      }
      for (const record of customer.services) {
        serviceIds.add(String(record.service));
      }
    }

    // fetch all referenced wigs (with category)
    const allWigIds = new Set([...Array.from(wigIds)]);
    const hairdresserSales = await HairdresserSale.find().populate<{ hairdresser: IHairdresser }>("hairdresser");
    for (const hs of hairdresserSales) {
      for (const item of saleItems(hs)) {
        if (item.kind === "Wig") allWigIds.add(String(item.refs[0]));
        else if (item.kind === "Product") productIds.add(String(item.refs[0]));
      }
    }

    const productSales = await ProductSale.find();
    for (const sale of productSales) for (const item of sale.items) productIds.add(String(item.refs[0]));

    const [products, wigs, services] = await Promise.all([
      Product.find({ _id: { $in: Array.from(productIds) } }).select("type price"),
      Wig.find({ _id: { $in: Array.from(allWigIds).filter((id) => id !== "undefined") } }).select("name price category"),
      Service.find({ _id: { $in: Array.from(serviceIds) } }).select("name price"),
    ]);

    const productMap = new Map<string, IProduct>(products.map((p) => [String(p._id), p]));
    const wigMap = new Map<string, IWig>(wigs.map((w) => [String(w._id), w]));
    const serviceMap = new Map<string, IService>(services.map((s) => [String(s._id), s]));

    const productsMap = new Map<string, MonthlySummaryEntry>();
    const customerWigsMap = new Map<string, MonthlySummaryEntry>();
    const hairdresserWigsMap = new Map<string, MonthlySummaryEntry>();
    const servicesMap = new Map<string, MonthlySummaryEntry>();

    const catLabel = (w: IWig) => w.category === "boutique" ? "בוטיק" : "סטנדרט";

    for (const customer of customers) {
      for (const purchase of customer.purchases) {
        const isProduct = purchase.itemType === "Product";
        if (isProduct) {
          const ref = productMap.get(String(purchase.item));
          const itemName = ref ? ref.type : "לא ידוע";
          const unitPrice = ref?.price ?? 0;
          addEntry(productsMap, monthKey(purchase.date), itemName, unitPrice, purchase.totalPrice, purchase.payments);
        } else {
          const ref = wigMap.get(String(purchase.item));
          const itemName = ref ? `${ref.name} (${catLabel(ref)})` : "לא ידוע";
          const unitPrice = ref?.price ?? 0;
          addEntry(customerWigsMap, monthKey(purchase.date), itemName, unitPrice, purchase.totalPrice, purchase.payments);
        }
      }

      for (const record of customer.services) {
        const ref = serviceMap.get(String(record.service));
        const serviceName = ref?.name ?? "לא ידוע";
        const unitPrice = ref?.price ?? 0;
        addEntry(servicesMap, monthKey(record.date), serviceName, unitPrice, record.price, record.payments);
      }
    }

    // מכירות ממסך המוצרים
    for (const sale of productSales) {
      const payments = splitPayments(sale.payments, sale.items.map(lineTotal));
      sale.items.forEach((item, i) => {
        const ref = productMap.get(String(item.refs[0]));
        addEntry(productsMap, monthKey(sale.date), ref?.type ?? item.description, ref?.price ?? 0, lineTotal(item), payments[i], item.quantity);
      });
    }

    // פאניות: כל שורה במכירה נספרת לפי הסוג שלה, עם החלק שלה בתשלומים
    const hairdressersByCatMap = new Map<string, MonthlySummaryEntry>();
    for (const hs of hairdresserSales) {
      const items = saleItems(hs);
      const payments = splitPayments(hs.payments, items.map(lineTotal));
      const month = monthKey(hs.date);
      const h = hs.hairdresser as IHairdresser | null;
      const name = h ? `${h.firstName} ${h.lastName}` : "לא ידוע";
      items.forEach((item, i) => {
        const total = lineTotal(item);
        let group = KIND_LABELS[item.kind];
        if (item.kind === "Wig") {
          const ref = wigMap.get(String(item.refs[0]));
          group = ref?.category === "boutique" ? "בוטיק" : "סטנדרט";
          addEntry(hairdresserWigsMap, month, ref ? `${ref.name} (${catLabel(ref)})` : "לא ידוע", ref?.price ?? 0, total, payments[i]);
        } else if (item.kind === "Product") {
          const ref = productMap.get(String(item.refs[0]));
          addEntry(productsMap, month, ref?.type ?? item.description, ref?.price ?? 0, total, payments[i], item.quantity);
        }
        addEntry(hairdressersByCatMap, month, `${name} — ${group}`, 0, total, payments[i], item.quantity);
      });
    }

    // ספקים: רכישות של החודש, ומה ששולם בו לפי תאריך התשלום
    const suppliersData = await Supplier.find().select("name transactions");
    const suppliersMap = new Map<string, MonthlySummaryEntry>();
    for (const supplier of suppliersData) {
      for (const tx of supplier.transactions) {
        if (tx.type === "purchase") addEntry(suppliersMap, monthKey(tx.date), supplier.name, 0, tx.amount, tx.payments);
        else addPayments(suppliersMap, supplier.name, 0, transactionPayments(tx));
      }
    }

    // עובדות: שכר לתשלום vs ששולם לפי חודש
    const employeeMonthlyData = await EmployeeMonthly.find()
      .populate<{ employee: { firstName: string; lastName: string; hourlyRate: number } }>("employee")
      .select("employee date hoursWorked salaryPaid payments");
    const employeesMap = new Map<string, MonthlySummaryEntry>();
    for (const em of employeeMonthlyData) {
      const emp = em.employee as any;
      const name = emp ? `${emp.firstName} ${emp.lastName}` : "לא ידוע";
      const entry = getEntry(employeesMap, monthKey(em.date), name, emp?.hourlyRate ?? 0);
      entry.quantity = round2(entry.quantity + em.hoursWorked);
      entry.totalPrice = round2(entry.totalPrice + em.salaryPaid); // לפי התלוש, לא לפי השעות
      // כל תשלום בחודש שבו שולם. סכומים ישנים בלי תאריך תשלום נספרים בחודש העבודה
      entry.received = round2(entry.received + em.salaryPaid - activeSum(em.payments));
      addPayments(employeesMap, name, emp?.hourlyRate ?? 0, em.payments, monthKey(em.date));
    }

    res.json({
      products: toSortedArray(productsMap),
      customerWigs: toSortedArray(customerWigsMap),
      hairdresserWigs: toSortedArray(hairdresserWigsMap),
      hairdressersByCategory: toSortedArray(hairdressersByCatMap),
      services: toSortedArray(servicesMap),
      suppliers: toSortedArray(suppliersMap),
      employees: toSortedArray(employeesMap),
    });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

// ────────────────────────────────────────────────────────────────────
// סיכום לפי חודש ולפי שנה: כמה נמכר, כמה נכנס פיזית, הוצאות ורווח
// ────────────────────────────────────────────────────────────────────
interface CategoryEntry {
  label: string;
  amount: number;
  type: "income" | "expense";
}

interface PeriodSummary {
  incomeCommitted: number; // כמה עשיתי: כל המכירות של התקופה במחיר מלא
  incomeReceived: number; // כמה נכנס פיזית בתקופה, עד היום
  // מאיפה הגיע מה שנכנס
  receivedFrom: { current: number; previous: number; advance: number };
  expected: number; // תשלומים שתאריכם בתקופה, אבל עוד לא הגיע
  // מה קרה עם המכירות של התקופה. הסכום שווה ל-incomeCommitted
  salesStatus: { received: number; upcoming: number; unsettled: number };
  methods: MethodAmount[]; // לפי תאריך התשלום. received מסתכם ל-incomeReceived
  expenses: number; // מה שיצא בתקופה, עד היום
  expectedExpenses: number; // תשלומים שתאריכם בתקופה, אבל עוד לא ירדו
  profit: number; // נכנס פיזית פחות הוצאות
  categories: CategoryEntry[];
}

interface Sale {
  date: Date;
  total: number;
  payments: IPayment[];
  parts: { label: string; total: number }[]; // חלוקת המכירה לפי סוג ההכנסה
}

interface ExpenseItem {
  date: Date;
  amount: number;
  label: string;
  planned?: boolean; // יש תאריך ירידה מדויק: לפני שהגיע נחשב "עוד צפוי לרדת"
}

// keyLength: 7 = לפי חודש (YYYY-MM), 4 = לפי שנה (YYYY)
const summarizePeriods = (sales: Sale[], expenses: ExpenseItem[], keyLength: 7 | 4) => {
  const today = israelDateKey();
  const periods = new Map<string, PeriodSummary>();
  const keyOf = (date: Date) => date.toISOString().slice(0, keyLength);

  const get = (key: string): PeriodSummary => {
    let period = periods.get(key);
    if (!period) {
      period = {
        incomeCommitted: 0,
        incomeReceived: 0,
        receivedFrom: { current: 0, previous: 0, advance: 0 },
        expected: 0,
        salesStatus: { received: 0, upcoming: 0, unsettled: 0 },
        methods: [],
        expenses: 0,
        expectedExpenses: 0,
        profit: 0,
        categories: [],
      };
      periods.set(key, period);
    }
    return period;
  };

  const addCategory = (period: PeriodSummary, type: CategoryEntry["type"], label: string, amount: number) => {
    const existing = period.categories.find((c) => c.type === type && c.label === label);
    if (existing) existing.amount = round2(existing.amount + amount);
    else period.categories.push({ label, amount, type });
  };

  for (const sale of sales) {
    const saleKey = keyOf(sale.date);
    const salePeriod = get(saleKey);
    const status = summarizePayments(sale.payments, sale.total);
    salePeriod.incomeCommitted = round2(salePeriod.incomeCommitted + sale.total);
    salePeriod.salesStatus.received = round2(salePeriod.salesStatus.received + status.received);
    salePeriod.salesStatus.upcoming = round2(salePeriod.salesStatus.upcoming + status.upcoming);
    salePeriod.salesStatus.unsettled = round2(salePeriod.salesStatus.unsettled + status.unsettled);

    const shares = splitPayments(sale.payments, sale.parts.map((p) => p.total));
    for (const [index, payment] of sale.payments.entries()) {
      if (payment.returned) continue;
      const key = keyOf(payment.date);
      const period = get(key);
      addMethodAmount(period.methods, payment, today);
      if (paymentDay(payment) > today) {
        period.expected = round2(period.expected + payment.amount);
        continue;
      }
      const source = saleKey === key ? "current" : saleKey < key ? "previous" : "advance";
      period.receivedFrom[source] = round2(period.receivedFrom[source] + payment.amount);
      period.incomeReceived = round2(period.incomeReceived + payment.amount);
      sale.parts.forEach((part, i) => {
        if (shares[i][index].amount) addCategory(period, "income", part.label, shares[i][index].amount);
      });
    }
  }

  for (const expense of expenses) {
    const period = get(keyOf(expense.date));
    if (expense.planned && paymentDay(expense) > today) {
      period.expectedExpenses = round2(period.expectedExpenses + expense.amount);
      continue;
    }
    period.expenses = round2(period.expenses + expense.amount);
    addCategory(period, "expense", expense.label, expense.amount);
  }

  return Array.from(periods, ([key, period]) => {
    period.profit = round2(period.incomeReceived - period.expenses);
    period.categories.sort((a, b) =>
      a.type !== b.type ? (a.type === "income" ? -1 : 1) : b.amount - a.amount
    );
    return { key, ...period };
  }).sort((a, b) => a.key.localeCompare(b.key));
};

export const getYearlySummary = async (_req: Request, res: Response) => {
  try {
    await recordDueExpenses();
    const [customers, hairdresserSales, suppliers, employeeMonthly, fixedExpenses, productSales] = await Promise.all([
      Customer.find().select("purchases services"),
      HairdresserSale.find(),
      Supplier.find().select("name transactions"),
      EmployeeMonthly.find().select("date salaryPaid payments"),
      Expense.find({ skipped: { $ne: true } }).select("name payments"),
      ProductSale.find().select("date totalPrice payments"),
    ]);

    const wigIds = new Set<string>(
      hairdresserSales.flatMap((hs) => saleItems(hs).filter((i) => i.kind === "Wig" && i.refs.length).map((i) => String(i.refs[0])))
    );
    for (const c of customers)
      for (const p of c.purchases) if (p.itemType === "Wig") wigIds.add(String(p.item));
    const wigs = await Wig.find({ _id: { $in: Array.from(wigIds) } }).select("category");
    const wigCategory = new Map(wigs.map((w) => [String(w._id), w.category]));
    const catLabel = (wigId: unknown) => (wigCategory.get(String(wigId)) === "boutique" ? "בוטיק" : "סטנדרט");

    const sales: Sale[] = [];
    for (const customer of customers) {
      for (const p of customer.purchases) {
        const label = p.itemType === "Wig" ? `פאות לקוחות - ${catLabel(p.item)}` : "מוצרים";
        sales.push({ date: p.date, total: p.totalPrice, payments: p.payments, parts: [{ label, total: p.totalPrice }] });
      }
      for (const s of customer.services)
        sales.push({ date: s.date, total: s.price, payments: s.payments, parts: [{ label: "שירותים", total: s.price }] });
    }
    for (const hs of hairdresserSales)
      sales.push({ date: hs.date, total: hs.totalPrice, payments: hs.payments, parts: saleItems(hs).map((item) => ({
        label: item.kind === "Wig" ? `פאות פאניות - ${catLabel(item.refs[0])}` : `פאניות - ${KIND_LABELS[item.kind]}`,
        total: lineTotal(item),
      })) });

    for (const s of productSales)
      sales.push({ date: s.date, total: s.totalPrice, payments: s.payments, parts: [{ label: "מוצרים", total: s.totalPrice }] });

    // הוצאות: תשלומים לספקים, הוצאות שוטפות, ושכר ששולם בפועל
    const expenses: ExpenseItem[] = [];
    for (const supplier of suppliers)
      for (const tx of supplier.transactions)
        for (const p of transactionPayments(tx))
          if (!p.returned) expenses.push({ date: p.date, amount: p.amount, label: `ספקים - ${supplier.name}`, planned: true });
    for (const e of fixedExpenses)
      for (const p of e.payments)
        if (!p.returned) expenses.push({ date: p.date, amount: p.amount, label: `הוצאות שוטפות - ${e.name}`, planned: true });
    for (const em of employeeMonthly) {
      for (const p of em.payments)
        if (!p.returned) expenses.push({ date: p.date, amount: p.amount, label: "משכורות", planned: true });
      // סכומים ישנים בלי תאריך תשלום נספרים בחודש העבודה
      const undocumented = round2(em.salaryPaid - activeSum(em.payments));
      if (undocumented > 0) expenses.push({ date: em.date, amount: undocumented, label: "משכורות" });
    }

    res.json({
      today: israelDateKey(),
      months: summarizePeriods(sales, expenses, 7).map(({ key, ...m }) => ({ month: key, ...m })),
      years: summarizePeriods(sales, expenses, 4).map(({ key, ...y }) => ({ year: key, ...y })),
    });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
};

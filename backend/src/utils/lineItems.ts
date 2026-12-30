import { ILineItem, LINE_KINDS, LineKind } from "../models/LineItem";
import { IHairdresserSale } from "../models/HairdresserSale";
import { IPayment } from "../models/Payment";
import { round2 } from "./salary";

export const parseKind = (value: unknown): LineKind => {
  if (!LINE_KINDS.includes(value as LineKind)) throw new Error("יש לבחור סוג לכל שורה");
  return value as LineKind;
};

export const parseQuantity = (value: unknown): number => {
  const n = Number(value ?? 1);
  if (!Number.isInteger(n) || n < 1) throw new Error("הכמות צריכה להיות מספר שלם, 1 לפחות");
  return n;
};

export const parseUnitPrice = (value: unknown): number => {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isFinite(n) || n < 0) {
    throw new Error("יש להזין מחיר לכל שורה");
  }
  return round2(n);
};

export const parseDescription = (value: unknown): string => {
  const text = String(value ?? "").trim();
  if (!text) throw new Error("יש לכתוב תיאור לכל שורה");
  return text;
};

export const lineTotal = (line: { quantity: number; unitPrice: number }): number => round2(line.quantity * line.unitPrice);

export const linesTotal = (lines: ILineItem[]): number => round2(lines.reduce((s, l) => s + lineTotal(l), 0));

// שורות המכירה. במכירות ישנות אין פירוט, רק פאה אחת
export const saleItems = (sale: Pick<IHairdresserSale, "items" | "wig" | "totalPrice">): ILineItem[] =>
  sale.items?.length
    ? sale.items
    : [{ kind: "Wig", refs: sale.wig ? [sale.wig as any] : [], description: "פאה", quantity: 1, unitPrice: sale.totalPrice }];

// מחלק כל תשלום בין השורות לפי המחיר שלהן. החלוקה מצטברת, ולכן כשהכול שולם
// כל שורה מקבלת בדיוק את המחיר שלה, והסכום של כל תשלום נשמר עד האגורה
export const splitPayments = (payments: IPayment[], totals: number[]): IPayment[][] => {
  const cents = totals.map((t) => Math.round(t * 100));
  const whole = cents.reduce((s, c) => s + c, 0);
  const sharesOf = (amount: number): number[] => {
    let before = 0;
    let previous = 0;
    return cents.map((c, i) => {
      before += c;
      const edge = i === cents.length - 1 ? amount : whole ? Math.round((amount * before) / whole) : 0;
      const share = edge - previous;
      previous = edge;
      return share;
    });
  };

  let paid = 0;
  const result: IPayment[][] = totals.map(() => []);
  for (const p of payments) {
    const amount = Math.round(p.amount * 100);
    const from = sharesOf(paid);
    const to = sharesOf(paid + amount);
    if (!p.returned) paid += amount;
    result.forEach((list, i) => list.push({
      amount: (to[i] - from[i]) / 100, date: p.date, method: p.method, returned: p.returned,
    }));
  }
  return result;
};
